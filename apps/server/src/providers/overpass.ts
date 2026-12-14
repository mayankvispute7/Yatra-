/*
 * Portions adapted from TravelerHub (https://github.com/TravelerHub/TravelHub),
 * commit fc6bb08, MIT License, Copyright (c) 2026 TravelerHub contributors.
 * Source: backend/services/discovery_overpass.py
 * See docs/THIRD_PARTY_NOTICES.md.
 */
import { haversineMeters, type VenueCandidate, type VenueCategoryFilter } from '@yatra/shared';
import type { AppEnv } from '../config/env.js';
import type { VenueProvider, VenueSearchParams, VenueSearchResult } from './venues.js';

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: 'N' | 'W' | 'R';
    osm_value?: string;
    name?: string;
    housenumber?: string;
    street?: string;
    district?: string;
    city?: string;
    postcode?: string;
  };
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

export function buildOverpassQuery(
  filters: Array<{ kind: 'node' | 'way'; tag: string }>,
  lat: number,
  lng: number,
  radiusMeters: number,
  limit = 25,
): string {
  const blocks = filters.map(
    (f) => `  ${f.kind}${f.tag}(around:${radiusMeters},${lat},${lng});`,
  );
  return `[out:json][timeout:6];\n(\n${blocks.join('\n')}\n);\nout center ${limit};\n`;
}

function filtersForCategory(
  category: VenueCategoryFilter,
): Array<{ kind: 'node' | 'way'; tag: string }> {
  switch (category) {
    case 'cafe':
      return [
        { kind: 'node', tag: '["amenity"="cafe"]' },
        { kind: 'way', tag: '["amenity"="cafe"]' },
      ];
    case 'restaurant':
      return [
        { kind: 'node', tag: '["amenity"="restaurant"]' },
        { kind: 'node', tag: '["amenity"="fast_food"]' },
        { kind: 'way', tag: '["amenity"="restaurant"]' },
      ];
    case 'park':
      return [
        { kind: 'node', tag: '["leisure"="park"]' },
        { kind: 'way', tag: '["leisure"="park"]' },
        { kind: 'way', tag: '["leisure"="garden"]' },
      ];
    case 'transit':
      return [
        { kind: 'node', tag: '["railway"="station"]' },
        { kind: 'node', tag: '["station"="subway"]' },
        { kind: 'node', tag: '["amenity"="bus_station"]' },
      ];
    case 'all':
    default:
      return [
        { kind: 'node', tag: '["amenity"="cafe"]' },
        { kind: 'node', tag: '["amenity"="restaurant"]' },
        { kind: 'way', tag: '["leisure"="park"]' },
        { kind: 'node', tag: '["tourism"="attraction"]' },
      ];
  }
}

function photonQueriesForCategory(
  category: VenueCategoryFilter,
): Array<{ q: string; tag: string }> {
  switch (category) {
    case 'cafe':
      return [
        { q: 'cafe', tag: 'amenity:cafe' },
        { q: 'coffee', tag: 'amenity:cafe' },
        { q: 'tea', tag: 'amenity:cafe' },
      ];
    case 'restaurant':
      return [
        { q: 'restaurant', tag: 'amenity:restaurant' },
        { q: 'kitchen', tag: 'amenity:restaurant' },
        { q: 'bistro', tag: 'amenity:restaurant' },
      ];
    case 'park':
      return [
        { q: 'park', tag: 'leisure:park' },
        { q: 'garden', tag: 'leisure:garden' },
      ];
    case 'transit':
      return [
        { q: 'station', tag: 'railway:station' },
        { q: 'metro', tag: 'station:subway' },
        { q: 'bus', tag: 'amenity:bus_station' },
      ];
    case 'all':
    default:
      return [
        { q: 'cafe', tag: 'amenity:cafe' },
        { q: 'coffee', tag: 'amenity:cafe' },
        { q: 'restaurant', tag: 'amenity:restaurant' },
        { q: 'park', tag: 'leisure:park' },
      ];
  }
}

function normalizeOsmAddress(tags: Record<string, string>): string | null {
  const line1 = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ').trim();
  const line2 = [tags['addr:suburb'], tags['addr:city'], tags['addr:postcode']]
    .filter(Boolean)
    .join(', ')
    .trim();
  if (line1 && line2) return `${line1}, ${line2}`;
  return line1 || line2 || tags['addr:full'] || null;
}

function computeTransparentRankScore(params: {
  distanceMeters: number;
  radiusMeters: number;
  category: string;
  requestedCategory: VenueCategoryFilter;
  address: string | null;
  openingHours: string | null;
  website: string | null;
  phone: string | null;
}): number {
  const normalizedDist = Math.max(0, 1 - params.distanceMeters / Math.max(params.radiusMeters, 500));
  let score = normalizedDist * 70;

  const catLower = params.category.toLowerCase();
  if (params.requestedCategory !== 'all') {
    score += 15;
  } else if (catLower === 'cafe' || catLower === 'restaurant' || catLower === 'park') {
    score += 12;
  } else {
    score += 6;
  }

  if (params.address) score += 6;
  if (params.openingHours) score += 4;
  if (params.website) score += 3;
  if (params.phone) score += 2;

  return Math.round(score * 10) / 10;
}

function elementToCandidate(
  el: OverpassElement,
  midLat: number,
  midLng: number,
  radiusMeters: number,
  requestedCategory: VenueCategoryFilter,
): VenueCandidate | null {
  const tags = el.tags;
  if (!tags?.name) return null;

  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;

  const rawCategory =
    tags.amenity ?? tags.leisure ?? tags.tourism ?? tags.railway ?? tags.station ?? 'place';
  const category = rawCategory.replace(/_/g, ' ');
  const distanceFromMidpointMeters = Math.round(haversineMeters(midLat, midLng, lat, lng));
  if (distanceFromMidpointMeters > radiusMeters) return null;

  const address = normalizeOsmAddress(tags);
  const openingHours = tags.opening_hours ?? null;
  const website = tags.website ?? tags['contact:website'] ?? null;
  const phone = tags.phone ?? tags['contact:phone'] ?? null;

  return {
    id: `osm:${el.type}:${el.id}`,
    provider: 'overpass',
    name: tags.name,
    category,
    lat,
    lng,
    distanceFromMidpointMeters,
    address,
    rating: null,
    ratingCount: null,
    photoUrl: null,
    photoAttribution: null,
    externalUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    attributionText: OSM_ATTRIBUTION,
    openingHours,
    website,
    phone,
    rankScore: computeTransparentRankScore({
      distanceMeters: distanceFromMidpointMeters,
      radiusMeters,
      category,
      requestedCategory,
      address,
      openingHours,
      website,
      phone,
    }),
  };
}

function photonFeatureToCandidate(
  feature: PhotonFeature,
  midLat: number,
  midLng: number,
  radiusMeters: number,
  requestedCategory: VenueCategoryFilter,
): VenueCandidate | null {
  const props = feature.properties;
  const coords = feature.geometry?.coordinates;
  if (!props?.name || !props.osm_id || !coords || coords.length < 2) return null;

  const [lng, lat] = coords;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;

  const distanceFromMidpointMeters = Math.round(haversineMeters(midLat, midLng, lat, lng));
  if (distanceFromMidpointMeters > radiusMeters) return null;

  const osmType =
    props.osm_type === 'W' ? 'way' : props.osm_type === 'R' ? 'relation' : 'node';
  const category = (props.osm_value ?? 'place').replace(/_/g, ' ');
  const line1 = [props.housenumber, props.street].filter(Boolean).join(' ').trim();
  const line2 = [props.district, props.city, props.postcode].filter(Boolean).join(', ').trim();
  const address = line1 && line2 ? `${line1}, ${line2}` : line1 || line2 || null;

  return {
    id: `osm:${osmType}:${props.osm_id}`,
    provider: 'overpass',
    name: props.name,
    category,
    lat,
    lng,
    distanceFromMidpointMeters,
    address,
    rating: null,
    ratingCount: null,
    photoUrl: null,
    photoAttribution: null,
    externalUrl: `https://www.openstreetmap.org/${osmType}/${props.osm_id}`,
    attributionText: OSM_ATTRIBUTION,
    openingHours: null,
    website: null,
    phone: null,
    rankScore: computeTransparentRankScore({
      distanceMeters: distanceFromMidpointMeters,
      radiusMeters,
      category,
      requestedCategory,
      address,
      openingHours: null,
      website: null,
      phone: null,
    }),
  };
}

export class OverpassVenueProvider implements VenueProvider {
  readonly name = 'overpass' as const;
  private readonly cache = new Map<string, { expiresAt: number; result: VenueSearchResult }>();
  private readonly env: AppEnv;

  constructor(env: AppEnv) {
    this.env = env;
  }

  private cacheKey(params: VenueSearchParams): string {
    const rLat = Math.round(params.lat * 500) / 500;
    const rLng = Math.round(params.lng * 500) / 500;
    return `${rLat}:${rLng}:${params.radiusMeters}:${params.category}`;
  }

  private async queryEndpoint(endpoint: string, query: string): Promise<OverpassElement[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_500);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': this.env.OVERPASS_USER_AGENT,
          Accept: 'application/json',
        },
        body: new URLSearchParams({ data: query }).toString(),
        signal: controller.signal,
      });
      if (!resp.ok) {
        throw new Error(`Overpass HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as { elements?: OverpassElement[] };
      if (!Array.isArray(data.elements)) {
        throw new Error('Invalid Overpass JSON response');
      }
      return data.elements;
    } finally {
      clearTimeout(timer);
    }
  }

  private async queryPhotonFallback(params: VenueSearchParams): Promise<VenueCandidate[] | null> {
    const degLat = params.radiusMeters / 111_320;
    const degLng =
      params.radiusMeters / (111_320 * Math.max(0.1, Math.cos((params.lat * Math.PI) / 180)));
    const bbox = `${(params.lng - degLng).toFixed(5)},${(params.lat - degLat).toFixed(5)},${(params.lng + degLng).toFixed(5)},${(params.lat + degLat).toFixed(5)}`;

    const queries = photonQueriesForCategory(params.category);
    let anySuccess = false;
    const collected: VenueCandidate[] = [];

    const results = await Promise.all(
      queries.map(async ({ q, tag }) => {
        try {
          const url = `https://photon.komoot.io/api?q=${encodeURIComponent(q)}&osm_tag=${encodeURIComponent(tag)}&lat=${params.lat}&lon=${params.lng}&bbox=${bbox}&limit=10`;
          const resp = await fetch(url, {
            headers: {
              'User-Agent': this.env.OVERPASS_USER_AGENT,
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(6_000),
          });
          if (!resp.ok) return [];
          anySuccess = true;
          const data = (await resp.json()) as { features?: PhotonFeature[] };
          return Array.isArray(data.features) ? data.features : [];
        } catch {
          return [];
        }
      }),
    );

    if (!anySuccess) return null;

    for (const feature of results.flat()) {
      const card = photonFeatureToCandidate(
        feature,
        params.lat,
        params.lng,
        params.radiusMeters,
        params.category,
      );
      if (card) collected.push(card);
    }
    return collected;
  }

  async searchNearby(params: VenueSearchParams): Promise<VenueSearchResult> {
    const now = Date.now();
    const key = this.cacheKey(params);
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.result;
    }

    const query = buildOverpassQuery(
      filtersForCategory(params.category),
      params.lat,
      params.lng,
      params.radiusMeters,
      25,
    );

    const endpoints = Array.from(
      new Set([this.env.OVERPASS_ENDPOINT, this.env.OVERPASS_FALLBACK_ENDPOINT]),
    );

    let candidates: VenueCandidate[] | null = null;
    for (const endpoint of endpoints) {
      try {
        const elements = await this.queryEndpoint(endpoint, query);
        candidates = elements
          .map((el) =>
            elementToCandidate(el, params.lat, params.lng, params.radiusMeters, params.category),
          )
          .filter((c): c is VenueCandidate => c !== null);
        break;
      } catch {
        // Try next mirror or Photon OSM fallback
      }
    }

    if (candidates === null) {
      candidates = await this.queryPhotonFallback(params);
    }

    if (candidates === null) {
      return {
        candidates: [],
        provider: 'overpass',
        attribution: OSM_ATTRIBUTION,
        unavailableReason:
          'Nearby venue search is temporarily busy or unavailable. Your geographic meeting point is still valid—retry in a moment.',
      };
    }

    const deduped = new Map<string, VenueCandidate>();
    for (const card of candidates) {
      if (!deduped.has(card.id)) {
        deduped.set(card.id, card);
      }
    }

    const sorted = Array.from(deduped.values())
      .sort((a, b) => {
        const scoreDiff = (b.rankScore ?? 0) - (a.rankScore ?? 0);
        if (Math.abs(scoreDiff) > 0.05) return scoreDiff;
        return a.distanceFromMidpointMeters - b.distanceFromMidpointMeters;
      })
      .slice(0, 20);

    const result: VenueSearchResult = {
      candidates: sorted,
      provider: 'overpass',
      attribution: OSM_ATTRIBUTION,
      unavailableReason:
        sorted.length === 0
          ? 'No matching venues found within this radius. Try expanding the search radius.'
          : null,
    };

    this.cache.set(key, { expiresAt: now + CACHE_TTL_MS, result });
    return result;
  }

  async getPlaceDetails(): Promise<null> {
    return null;
  }
}
