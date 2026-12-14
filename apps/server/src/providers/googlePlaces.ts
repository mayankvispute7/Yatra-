import { haversineMeters, type VenueCandidate, type VenueCategoryFilter } from '@yatra/shared';
import type { AppEnv } from '../config/env.js';
import type { VenueProvider, VenueSearchParams, VenueSearchResult } from './venues.js';

interface GooglePlaceItem {
  id: string;
  displayName?: { text?: string };
  primaryTypeDisplayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  photos?: Array<{
    name: string;
    authorAttributions?: Array<{ displayName?: string }>;
  }>;
}

function googleTypesForCategory(category: VenueCategoryFilter): string[] {
  switch (category) {
    case 'cafe':
      return ['cafe', 'coffee_shop'];
    case 'restaurant':
      return ['restaurant'];
    case 'park':
      return ['park'];
    case 'transit':
      return ['transit_station', 'train_station', 'subway_station'];
    case 'all':
    default:
      return ['cafe', 'restaurant', 'park', 'tourist_attraction'];
  }
}

/**
 * Policy-gated Google Places (New) adapter.
 * Will refuse to make external calls unless GOOGLE_PLACES_POLICY_APPROVED === 'true'
 * and VENUE_PROVIDER_API_KEY is configured.
 * Per Google Maps Platform policies, Google Places results must be displayed in cards
 * with Google attribution and googleMapsUri (never plotted as pins on a non-Google map,
 * and never cached persistently beyond place_id).
 */
export class GooglePlacesVenueProvider implements VenueProvider {
  readonly name = 'google' as const;
  private readonly env: AppEnv;

  constructor(env: AppEnv) {
    this.env = env;
  }

  private isApprovedAndConfigured(): boolean {
    return (
      this.env.GOOGLE_PLACES_POLICY_APPROVED === 'true' &&
      this.env.VENUE_PROVIDER_API_KEY.trim().length > 0
    );
  }

  async searchNearby(params: VenueSearchParams): Promise<VenueSearchResult> {
    if (!this.isApprovedAndConfigured()) {
      return {
        candidates: [],
        provider: 'none',
        attribution: '',
        unavailableReason:
          'Google Places provider is disabled pending explicit policy approval and API key configuration.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const resp = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.env.VENUE_PROVIDER_API_KEY,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.primaryTypeDisplayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.googleMapsUri,places.photos',
        },
        body: JSON.stringify({
          includedTypes: googleTypesForCategory(params.category),
          maxResultCount: 15,
          locationRestriction: {
            circle: {
              center: { latitude: params.lat, longitude: params.lng },
              radius: params.radiusMeters,
            },
          },
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        return {
          candidates: [],
          provider: 'google',
          attribution: 'Powered by Google',
          unavailableReason: 'Google Places temporarily unavailable.',
        };
      }

      const json = (await resp.json()) as { places?: GooglePlaceItem[] };
      const places = Array.isArray(json.places) ? json.places : [];

      const candidates: VenueCandidate[] = places
        .filter((p) => p.id && p.displayName?.text && p.location)
        .map((p) => {
          const lat = p.location!.latitude;
          const lng = p.location!.longitude;
          const firstPhoto = p.photos?.[0];
          const photoAttr = firstPhoto?.authorAttributions?.[0]?.displayName ?? null;
          return {
            id: p.id,
            provider: 'google',
            name: p.displayName!.text!,
            category: p.primaryTypeDisplayName?.text ?? 'Venue',
            lat,
            lng,
            distanceFromMidpointMeters: Math.round(
              haversineMeters(params.lat, params.lng, lat, lng),
            ),
            address: p.formattedAddress ?? null,
            rating: typeof p.rating === 'number' ? p.rating : null,
            ratingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
            photoUrl: null,
            photoAttribution: photoAttr,
            externalUrl: p.googleMapsUri ?? null,
            attributionText: 'Powered by Google',
          };
        });

      return {
        candidates,
        provider: 'google',
        attribution: 'Powered by Google',
        unavailableReason:
          candidates.length === 0 ? 'No matching Google Places found near midpoint.' : null,
      };
    } catch {
      return {
        candidates: [],
        provider: 'google',
        attribution: 'Powered by Google',
        unavailableReason: 'Google Places request timed out or failed.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async getPlaceDetails(): Promise<null> {
    return null;
  }
}
