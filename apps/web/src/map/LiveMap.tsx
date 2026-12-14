import { useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl';
import { AlertTriangle, Compass, Layers, Minus, Plus, RefreshCw } from 'lucide-react';
import type {
  LocationFreshness,
  MidpointState,
  PublicParticipant,
  RadarAlert,
  VenueCandidate,
} from '@yatra/shared';
import { buildMapStyle, type MapStyleMode } from './mapStyles';

interface LiveMapProps {
  participants: PublicParticipant[];
  myId: string;
  midpoint: MidpointState;
  venueCandidates: VenueCandidate[];
  focusedVenueId: string | null;
  selectedVenue: VenueCandidate | null;
  alerts: RadarAlert[];
  photoBlobUrls: Record<string, string>;
  focusTarget?: { lat: number; lng: number; seq: number } | null;
  onSelectVenueMarker?: (venue: VenueCandidate) => void;
}

const ACCURACY_SOURCE_ID = 'yatra-accuracy-circles';
const DEFAULT_CENTER: [number, number] = [77.5946, 12.9716];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function createParticipantPinElement(
  p: PublicParticipant,
  isMe: boolean,
  hasActiveAlert: boolean,
  photoUrl: string | undefined,
): HTMLDivElement {
  const size = isMe ? 38 : 34;
  const wrap = document.createElement('div');
  wrap.className = 'yatra-marker-wrap';

  const pinWrap = document.createElement('div');
  pinWrap.style.position = 'relative';
  pinWrap.style.width = `${size}px`;
  pinWrap.style.height = `${size}px`;

  if (isMe && p.freshness === 'LIVE') {
    const pulse = document.createElement('div');
    pulse.className = 'yatra-pulse-ring';
    pulse.style.background = p.color;
    pinWrap.appendChild(pulse);
  }

  const pin = document.createElement('div');
  pin.className = 'yatra-pin';
  pin.style.width = `${size}px`;
  pin.style.height = `${size}px`;
  pin.style.backgroundColor = p.color;

  if (hasActiveAlert) {
    pin.style.borderColor = '#dc2626';
    pin.style.borderWidth = '3px';
  } else if (p.freshness === 'RECENT') {
    pin.style.borderColor = '#f59e0b';
  } else if (p.freshness === 'STALE') {
    pin.style.opacity = '0.72';
    pin.style.borderStyle = 'dashed';
    pin.style.borderColor = '#ea580c';
  } else if (p.freshness === 'LOST') {
    pin.style.opacity = '0.48';
    pin.style.filter = 'grayscale(70%)';
    pin.style.borderColor = '#64748b';
  }

  if (photoUrl) {
    const img = document.createElement('img');
    img.src = photoUrl;
    img.alt = p.displayName;
    img.className = 'yatra-pin-img';
    pin.appendChild(img);
  } else {
    pin.textContent = getInitials(p.displayName);
  }

  pinWrap.appendChild(pin);
  wrap.appendChild(pinWrap);

  const label = document.createElement('div');
  label.className = 'yatra-pin-label';
  const suffix =
    p.freshness === 'STALE'
      ? ' · Stale'
      : p.freshness === 'LOST'
        ? ' · Lost'
        : p.freshness === 'RECENT'
          ? ' · Recent'
          : '';
  label.textContent = `${p.displayName}${isMe ? ' (You)' : ''}${suffix}`;
  if (hasActiveAlert) {
    label.style.borderColor = '#fca5a5';
    label.style.color = '#991b1b';
  }
  wrap.appendChild(label);
  return wrap;
}

function createMidpointElement(contributingCount: number): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'yatra-marker-wrap';

  const circle = document.createElement('div');
  circle.style.width = '36px';
  circle.style.height = '36px';
  circle.style.borderRadius = '9999px';
  circle.style.background = '#0f172a';
  circle.style.border = '3px solid #ffffff';
  circle.style.boxShadow = '0 4px 12px rgba(15,23,42,0.28)';
  circle.style.display = 'flex';
  circle.style.alignItems = 'center';
  circle.style.justifyContent = 'center';
  circle.style.color = '#ffffff';
  circle.style.fontSize = '14px';
  circle.style.fontWeight = '700';
  circle.textContent = '◎';
  wrap.appendChild(circle);

  const label = document.createElement('div');
  label.className = 'yatra-pin-label';
  label.style.background = '#0f172a';
  label.style.color = '#ffffff';
  label.style.borderColor = '#0f172a';
  label.textContent = `Meeting Point (${contributingCount})`;
  wrap.appendChild(label);
  return wrap;
}

function createCandidateVenueElement(
  index: number,
  name: string,
  isFocused: boolean,
): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'yatra-marker-wrap';

  const size = isFocused ? 32 : 28;
  const badge = document.createElement('div');
  badge.style.width = `${size}px`;
  badge.style.height = `${size}px`;
  badge.style.borderRadius = '10px';
  badge.style.background = isFocused ? '#2563eb' : '#ffffff';
  badge.style.color = isFocused ? '#ffffff' : '#0f172a';
  badge.style.border = isFocused ? '2.5px solid #ffffff' : '2px solid #0f172a';
  badge.style.boxShadow = '0 3px 10px rgba(15,23,42,0.22)';
  badge.style.display = 'flex';
  badge.style.alignItems = 'center';
  badge.style.justifyContent = 'center';
  badge.style.fontSize = '12px';
  badge.style.fontWeight = '700';
  badge.style.cursor = 'pointer';
  badge.textContent = String(index);
  wrap.appendChild(badge);

  if (isFocused) {
    const label = document.createElement('div');
    label.className = 'yatra-pin-label';
    label.style.background = '#2563eb';
    label.style.color = '#ffffff';
    label.style.borderColor = '#2563eb';
    label.textContent = name.slice(0, 26);
    wrap.appendChild(label);
  }
  return wrap;
}

function createSelectedVenueElement(name: string): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'yatra-marker-wrap';

  const badge = document.createElement('div');
  badge.style.width = '36px';
  badge.style.height = '36px';
  badge.style.borderRadius = '12px';
  badge.style.background = '#059669';
  badge.style.border = '2.5px solid #ffffff';
  badge.style.boxShadow = '0 4px 12px rgba(5,150,105,0.35)';
  badge.style.display = 'flex';
  badge.style.alignItems = 'center';
  badge.style.justifyContent = 'center';
  badge.style.color = '#ffffff';
  badge.style.fontSize = '16px';
  badge.style.cursor = 'pointer';
  badge.textContent = '★';
  wrap.appendChild(badge);

  const label = document.createElement('div');
  label.className = 'yatra-pin-label';
  label.style.background = '#059669';
  label.style.color = '#ffffff';
  label.style.borderColor = '#059669';
  label.textContent = name.slice(0, 26);
  wrap.appendChild(label);
  return wrap;
}

function freshnessColor(freshness: LocationFreshness, baseColor: string): string {
  if (freshness === 'LOST') return '#94a3b8';
  if (freshness === 'STALE') return '#ea580c';
  return baseColor;
}

function buildAccuracyCircleGeoJson(
  participants: PublicParticipant[],
): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  const features: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  const steps = 32;
  const earthRadius = 6371008.8;

  for (const p of participants) {
    if (!p.sharingConsent || !p.location || p.location.accuracy <= 15 || p.freshness === 'LOST') {
      continue;
    }
    const { lat, lng, accuracy } = p.location;
    const latRad = (lat * Math.PI) / 180;
    const angDist = accuracy / earthRadius;
    const ring: [number, number][] = [];

    for (let i = 0; i <= steps; i++) {
      const bearing = (i / steps) * 2 * Math.PI;
      const destLat = Math.asin(
        Math.sin(latRad) * Math.cos(angDist) +
          Math.cos(latRad) * Math.sin(angDist) * Math.cos(bearing),
      );
      const destLng =
        ((lng * Math.PI) / 180) +
        Math.atan2(
          Math.sin(bearing) * Math.sin(angDist) * Math.cos(latRad),
          Math.cos(angDist) - Math.sin(latRad) * Math.sin(destLat),
        );
      ring.push([(destLng * 180) / Math.PI, (destLat * 180) / Math.PI]);
    }

    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: {
        color: freshnessColor(p.freshness, p.color),
      },
    });
  }

  return { type: 'FeatureCollection', features };
}

export function LiveMap({
  participants,
  myId,
  midpoint,
  venueCandidates,
  focusedVenueId,
  selectedVenue,
  alerts,
  photoBlobUrls,
  focusTarget,
  onSelectVenueMarker,
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const participantMarkersRef = useRef<Record<string, { marker: Marker; key: string }>>(
    Object.create(null),
  );
  const candidateMarkersRef = useRef<Record<string, { marker: Marker; key: string }>>(
    Object.create(null),
  );
  const midpointMarkerRef = useRef<{ marker: Marker; key: string } | null>(null);
  const selectedVenueMarkerRef = useRef<{ marker: Marker; key: string } | null>(null);
  const userMovedRef = useRef(false);
  const skipMoveRef = useRef(false);
  const participantsRef = useRef(participants);
  const onSelectVenueMarkerRef = useRef(onSelectVenueMarker);

  const [styleMode, setStyleMode] = useState<MapStyleMode>('streets');
  const prevStyleModeRef = useRef<MapStyleMode>('streets');
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    onSelectVenueMarkerRef.current = onSelectVenueMarker;
  }, [onSelectVenueMarker]);

  const syncAccuracyLayer = (map: MapLibreMap, list: PublicParticipant[]) => {
    const data = buildAccuracyCircleGeoJson(list);
    const existing = map.getSource(ACCURACY_SOURCE_ID) as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      return;
    }
    if (!map.isStyleLoaded()) return;

    map.addSource(ACCURACY_SOURCE_ID, {
      type: 'geojson',
      data,
    });
    map.addLayer({
      id: 'yatra-accuracy-fill',
      type: 'fill',
      source: ACCURACY_SOURCE_ID,
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': 0.08,
      },
    });
    map.addLayer({
      id: 'yatra-accuracy-stroke',
      type: 'line',
      source: ACCURACY_SOURCE_ID,
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 1,
        'line-opacity': 0.45,
      },
    });
  };

  // Initialize MapLibre GL map with dedicated local worker
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    let disposed = false;
    setWorkerUrl('/workers/maplibre-gl-worker.mjs');
    setMapError(null);

    const map = new MapLibreMap({
      container: el,
      style: buildMapStyle('streets'),
      center: DEFAULT_CENTER,
      zoom: 5,
      attributionControl: false,
      pitchWithRotate: false,
    });

    map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.addControl(new AttributionControl({ compact: true }), 'bottom-right');

    const onMoveStart = (e: { originalEvent?: Event }) => {
      if (e.originalEvent && !skipMoveRef.current) {
        userMovedRef.current = true;
      }
      skipMoveRef.current = false;
    };

    const onStyleLoad = () => {
      if (disposed) return;
      setMapReady(true);
      setMapError(null);
      syncAccuracyLayer(map, participantsRef.current);
    };

    const onError = (e: { error?: { message?: string } }) => {
      if (disposed) return;
      const msg = e?.error?.message ?? '';
      if (/worker|style|failed to fetch|network/i.test(msg)) {
        setMapError('Map style or tiles could not be loaded. Check your network connection and retry.');
      }
    };

    map.on('movestart', onMoveStart);
    map.on('style.load', onStyleLoad);
    map.on('error', onError);
    mapRef.current = map;

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        map.resize();
      });
      ro.observe(el);
    }

    const pMarkers = participantMarkersRef;
    const cMarkers = candidateMarkersRef;
    return () => {
      disposed = true;
      ro?.disconnect();
      map.off('movestart', onMoveStart);
      map.off('style.load', onStyleLoad);
      map.off('error', onError);
      Object.values(pMarkers.current).forEach((entry) => entry.marker.remove());
      Object.values(cMarkers.current).forEach((entry) => entry.marker.remove());
      midpointMarkerRef.current?.marker.remove();
      selectedVenueMarkerRef.current?.marker.remove();
      pMarkers.current = Object.create(null);
      cMarkers.current = Object.create(null);
      midpointMarkerRef.current = null;
      selectedVenueMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [reloadSeq]);

  // Switch between Streets / Hybrid / Satellite only when styleMode changes after mount
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (prevStyleModeRef.current === styleMode) return;
    prevStyleModeRef.current = styleMode;
    setMapError(null);
    map.setStyle(buildMapStyle(styleMode));
  }, [styleMode]);

  // Sync accuracy circles, participant markers, midpoint, candidate venues, and selected venue
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (mapReady) {
      syncAccuracyLayer(map, participants);
    }

    const activeAlertIds = new Set(
      alerts
        .filter((a) => a.status === 'ACTIVE' || a.status === 'ACKNOWLEDGED' || a.status === 'UNAVAILABLE')
        .map((a) => a.participantId),
    );

    const visibleIds = new Set(
      participants
        .filter((p) => p.sharingConsent && p.location !== null)
        .map((p) => p.id),
    );

    for (const id of Object.keys(participantMarkersRef.current)) {
      if (!visibleIds.has(id)) {
        participantMarkersRef.current[id]?.marker.remove();
        delete participantMarkersRef.current[id];
      }
    }

    const bounds = new LngLatBounds();
    let boundsCount = 0;

    for (const p of participants) {
      if (!p.sharingConsent || !p.location) continue;
      const lngLat: [number, number] = [p.location.lng, p.location.lat];
      bounds.extend(lngLat);
      boundsCount++;

      const isMe = p.id === myId;
      const hasAlert = activeAlertIds.has(p.id);
      const photoUrl = photoBlobUrls[p.id];
      const key = `${p.displayName}:${p.color}:${p.freshness}:${isMe}:${hasAlert}:${photoUrl ?? ''}`;

      const existing = participantMarkersRef.current[p.id];
      if (!existing || existing.key !== key) {
        existing?.marker.remove();
        const el = createParticipantPinElement(p, isMe, hasAlert, photoUrl);
        const marker = new Marker({ element: el, anchor: 'center' })
          .setLngLat(lngLat)
          .addTo(map);
        marker.getElement().style.zIndex = isMe ? '30' : hasAlert ? '25' : '15';
        participantMarkersRef.current[p.id] = { marker, key };
      } else {
        existing.marker.setLngLat(lngLat);
      }
    }

    // Midpoint marker
    if (midpoint.available && midpoint.lat !== null && midpoint.lng !== null) {
      const lngLat: [number, number] = [midpoint.lng, midpoint.lat];
      bounds.extend(lngLat);
      boundsCount++;
      const key = `mid:${midpoint.contributingCount}`;
      if (!midpointMarkerRef.current || midpointMarkerRef.current.key !== key) {
        midpointMarkerRef.current?.marker.remove();
        const marker = new Marker({
          element: createMidpointElement(midpoint.contributingCount),
          anchor: 'center',
        })
          .setLngLat(lngLat)
          .addTo(map);
        marker.getElement().style.zIndex = '22';
        midpointMarkerRef.current = { marker, key };
      } else {
        midpointMarkerRef.current.marker.setLngLat(lngLat);
      }
    } else {
      midpointMarkerRef.current?.marker.remove();
      midpointMarkerRef.current = null;
    }

    // Candidate venue markers
    const nonGoogleCandidates = venueCandidates.filter(
      (v) => v.provider !== 'google' && v.id !== selectedVenue?.id,
    );
    const activeCandIds = new Set(nonGoogleCandidates.map((v) => v.id));

    for (const id of Object.keys(candidateMarkersRef.current)) {
      if (!activeCandIds.has(id)) {
        candidateMarkersRef.current[id]?.marker.remove();
        delete candidateMarkersRef.current[id];
      }
    }

    nonGoogleCandidates.forEach((v, idx) => {
      const lngLat: [number, number] = [v.lng, v.lat];
      bounds.extend(lngLat);
      boundsCount++;
      const isFocused = v.id === focusedVenueId;
      const key = `${idx}:${v.name}:${isFocused}`;
      const existing = candidateMarkersRef.current[v.id];

      if (!existing || existing.key !== key) {
        existing?.marker.remove();
        const el = createCandidateVenueElement(idx + 1, v.name, isFocused);
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onSelectVenueMarkerRef.current?.(v);
        });
        const marker = new Marker({ element: el, anchor: 'center' })
          .setLngLat(lngLat)
          .addTo(map);
        marker.getElement().style.zIndex = isFocused ? '28' : '18';
        candidateMarkersRef.current[v.id] = { marker, key };
      } else {
        existing.marker.setLngLat(lngLat);
      }
    });

    // Selected venue marker
    if (selectedVenue && selectedVenue.provider !== 'google') {
      const lngLat: [number, number] = [selectedVenue.lng, selectedVenue.lat];
      bounds.extend(lngLat);
      boundsCount++;
      const key = `sel:${selectedVenue.id}:${selectedVenue.name}`;
      if (!selectedVenueMarkerRef.current || selectedVenueMarkerRef.current.key !== key) {
        selectedVenueMarkerRef.current?.marker.remove();
        const el = createSelectedVenueElement(selectedVenue.name);
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onSelectVenueMarkerRef.current?.(selectedVenue);
        });
        const marker = new Marker({ element: el, anchor: 'center' })
          .setLngLat(lngLat)
          .addTo(map);
        marker.getElement().style.zIndex = '35';
        selectedVenueMarkerRef.current = { marker, key };
      } else {
        selectedVenueMarkerRef.current.marker.setLngLat(lngLat);
      }
    } else {
      selectedVenueMarkerRef.current?.marker.remove();
      selectedVenueMarkerRef.current = null;
    }

    if (!userMovedRef.current && boundsCount > 0) {
      skipMoveRef.current = true;
      if (boundsCount === 1) {
        const sw = bounds.getSouthWest();
        map.flyTo({
          center: [sw.lng, sw.lat],
          zoom: Math.max(map.getZoom(), 14.5),
          duration: 600,
          essential: true,
        });
      } else {
        map.fitBounds(bounds, {
          padding: { top: 72, bottom: 72, left: 72, right: 72 },
          maxZoom: 15.5,
          duration: 650,
        });
      }
    }
  }, [
    mapReady,
    participants,
    myId,
    midpoint,
    venueCandidates,
    focusedVenueId,
    selectedVenue,
    alerts,
    photoBlobUrls,
  ]);

  useEffect(() => {
    if (!focusTarget || !mapRef.current) return;
    skipMoveRef.current = true;
    mapRef.current.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: Math.max(mapRef.current.getZoom(), 15),
      duration: 650,
      essential: true,
    });
  }, [focusTarget]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    userMovedRef.current = false;
    const bounds = new LngLatBounds();
    let count = 0;

    for (const p of participants) {
      if (p.sharingConsent && p.location) {
        bounds.extend([p.location.lng, p.location.lat]);
        count++;
      }
    }
    if (midpoint.available && midpoint.lat !== null && midpoint.lng !== null) {
      bounds.extend([midpoint.lng, midpoint.lat]);
      count++;
    }
    for (const v of venueCandidates) {
      if (v.provider !== 'google') {
        bounds.extend([v.lng, v.lat]);
        count++;
      }
    }

    if (count > 1) {
      skipMoveRef.current = true;
      map.fitBounds(bounds, {
        padding: { top: 72, bottom: 72, left: 72, right: 72 },
        maxZoom: 15.5,
        duration: 650,
      });
    } else if (count === 1) {
      const c = bounds.getCenter();
      skipMoveRef.current = true;
      map.flyTo({ center: [c.lng, c.lat], zoom: 15, duration: 600 });
    }
  };

  return (
    <div className="relative h-full w-full min-h-[300px] bg-slate-100">
      <div
        ref={containerRef}
        aria-label="Live group map"
        className="h-full w-full min-h-[300px]"
      />

      {mapError && (
        <div
          role="alert"
          className="absolute left-3 right-16 top-14 z-30 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/95 px-3.5 py-2.5 text-xs text-amber-950 shadow-md backdrop-blur-xs"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>{mapError}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadSeq((s) => s + 1)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 font-semibold text-amber-900 hover:bg-amber-100"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {/* Streets / Hybrid / Satellite switcher */}
      <div className="absolute left-3 top-3 z-20 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-sm backdrop-blur-xs">
        <Layers className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-slate-500" />
        {(['streets', 'hybrid', 'satellite'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setStyleMode(m)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${
              styleMode === m
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Map zoom & recenter controls */}
      <div className="absolute right-3 top-16 z-20 flex flex-col gap-2">
        <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-sm backdrop-blur-xs">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
            aria-label="Zoom in"
            className="flex h-10 w-10 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-slate-50 active:bg-slate-100"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
            aria-label="Zoom out"
            className="flex h-10 w-10 items-center justify-center text-slate-700 hover:bg-slate-50 active:bg-slate-100"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={handleRecenter}
          aria-label="Fit group on map"
          title="Fit group on map"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/95 text-slate-700 shadow-sm backdrop-blur-xs hover:bg-slate-50 active:bg-slate-100"
        >
          <Compass className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
