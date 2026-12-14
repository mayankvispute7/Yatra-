import turfDistance from '@turf/distance';
import {
  LOCATION_FRESHNESS_THRESHOLDS_MS,
  RADAR_DEFAULTS,
} from '../constants/index.js';
import type { LocationFix, LocationFreshness } from '../types/index.js';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

/**
 * Great-circle distance in meters using @turf/distance (Earth radius 6,371,008.8 m).
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (lat1 === lat2 && lng1 === lng2) return 0;
  return turfDistance([lng1, lat1], [lng2, lat2], { units: 'meters' });
}

/**
 * Accuracy-adjusted conservative effective distance between two fixes:
 * max(0, haversineDistance - accuracyA - accuracyB)
 */
export function effectiveDistanceMeters(
  latA: number,
  lngA: number,
  accuracyA: number,
  latB: number,
  lngB: number,
  accuracyB: number,
): number {
  const raw = haversineMeters(latA, lng1Or(lngA), latB, lng2Or(lngB));
  return Math.max(0, raw - Math.max(0, accuracyA) - Math.max(0, accuracyB));
}

function lng1Or(v: number): number {
  return Number.isFinite(v) ? v : 0;
}
function lng2Or(v: number): number {
  return Number.isFinite(v) ? v : 0;
}

/**
 * Classify location freshness from server receive timestamp.
 */
export function classifyFreshness(
  receivedAt: number | null | undefined,
  now: number,
  sharingConsent: boolean,
): LocationFreshness {
  if (!sharingConsent || receivedAt === null || receivedAt === undefined) {
    return 'NONE';
  }
  const ageMs = Math.max(0, now - receivedAt);
  if (ageMs <= LOCATION_FRESHNESS_THRESHOLDS_MS.LIVE_MAX_MS) return 'LIVE';
  if (ageMs <= LOCATION_FRESHNESS_THRESHOLDS_MS.RECENT_MAX_MS) return 'RECENT';
  if (ageMs <= LOCATION_FRESHNESS_THRESHOLDS_MS.STALE_MAX_MS) return 'STALE';
  return 'LOST';
}

/**
 * Reject physically implausible jumps between consecutive accepted fixes.
 */
export function isPlausibleMove(
  prev: Pick<LocationFix, 'lat' | 'lng' | 'accuracy' | 'receivedAt'>,
  next: Pick<LocationFix, 'lat' | 'lng' | 'accuracy' | 'receivedAt'>,
  maxSpeedKmh: number = RADAR_DEFAULTS.maxPlausibleSpeedKmh,
): boolean {
  const dtMs = next.receivedAt - prev.receivedAt;
  const distMeters = haversineMeters(prev.lat, prev.lng, next.lat, next.lng);
  const accuracyAllowance = Math.max(0, prev.accuracy) + Math.max(0, next.accuracy);
  const netDistanceMeters = Math.max(0, distMeters - accuracyAllowance);

  if (dtMs <= 0) {
    return netDistanceMeters <= 50;
  }

  const dtSeconds = Math.max(1, dtMs / 1000);
  const speedKmh = (netDistanceMeters / 1000) / (dtSeconds / 3600);
  return speedKmh <= maxSpeedKmh;
}

export interface GeometricMedianResult {
  lat: number;
  lng: number;
  iterations: number;
  converged: boolean;
  method: 'weiszfeld-cosine-projected-median';
}

export function isValidCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function normalizeLng180(lng: number): number {
  let out = ((lng + 180) % 360 + 360) % 360 - 180;
  if (out === -180 && lng > 0) out = 180;
  return out;
}

/**
 * Computes the geometric median of 2D geographic coordinates using Weiszfeld's algorithm
 * in a local cosine-corrected tangent plane around the circular-mean longitude and mean latitude.
 * Handles invalid coordinates, duplicate coordinates, and +/-180 longitude boundaries deterministically.
 */
export function computeGeometricMedian(
  rawPoints: readonly LatLngPoint[],
  options?: { maxIterations?: number; toleranceDeg?: number },
): GeometricMedianResult | null {
  const validPoints = rawPoints
    .filter((p) => isValidCoordinate(p.lat, p.lng))
    .map((p) => ({ lat: p.lat, lng: normalizeLng180(p.lng) }))
    .sort((a, b) => (a.lat !== b.lat ? a.lat - b.lat : a.lng - b.lng));

  if (validPoints.length === 0) return null;
  if (validPoints.length === 1) {
    const p = validPoints[0]!;
    return {
      lat: p.lat,
      lng: p.lng,
      iterations: 0,
      converged: true,
      method: 'weiszfeld-cosine-projected-median',
    };
  }

  const maxIterations = options?.maxIterations ?? 200;
  const toleranceDeg = options?.toleranceDeg ?? 1e-7; // ~1.1 cm

  // Circular mean for longitude to detect antimeridian straddling (+/-180 deg)
  let sumSin = 0;
  let sumCos = 0;
  for (const p of validPoints) {
    const rad = (p.lng * Math.PI) / 180;
    sumSin += Math.sin(rad);
    sumCos += Math.cos(rad);
  }
  const refLng = (Math.atan2(sumSin, sumCos) * 180) / Math.PI;
  const unwrapped = validPoints.map((p) => {
    let dLng = p.lng - refLng;
    if (dLng > 180) dLng -= 360;
    if (dLng < -180) dLng += 360;
    return { lat: p.lat, lng: refLng + dLng, origLng: p.lng };
  });

  const meanLat = unwrapped.reduce((sum, p) => sum + p.lat, 0) / unwrapped.length;
  const cosLat = Math.max(0.05, Math.cos((meanLat * Math.PI) / 180));

  // Project to local isotropic coordinate space (y = lat, x = unwrappedLng * cosLat)
  const projected = unwrapped.map((p) => ({
    x: p.lng * cosLat,
    y: p.lat,
    lat: p.lat,
    lng: p.lng,
  }));

  let curX = projected.reduce((s, p) => s + p.x, 0) / projected.length;
  let curY = projected.reduce((s, p) => s + p.y, 0) / projected.length;

  // Handle exact coincidence if all points are identical
  const first = projected[0]!;
  if (projected.every((p) => Math.hypot(p.x - first.x, p.y - first.y) < 1e-10)) {
    return {
      lat: first.lat,
      lng: normalizeLng180(first.lng),
      iterations: 0,
      converged: true,
      method: 'weiszfeld-cosine-projected-median',
    };
  }

  const eps = 1e-10;
  let converged = false;
  let iterations = 0;

  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;
    let coincidentIndex = -1;

    for (let i = 0; i < projected.length; i++) {
      const p = projected[i]!;
      if (Math.hypot(curX - p.x, curY - p.y) < eps) {
        coincidentIndex = i;
        break;
      }
    }

    if (coincidentIndex !== -1) {
      const target = projected[coincidentIndex]!;
      let rx = 0;
      let ry = 0;
      let coincidentCount = 0;
      for (const p of projected) {
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < eps) {
          coincidentCount++;
        } else {
          rx += dx / d;
          ry += dy / d;
        }
      }
      const rNorm = Math.hypot(rx, ry);
      if (rNorm <= coincidentCount) {
        converged = true;
        curX = target.x;
        curY = target.y;
        break;
      }
      const stepScale = Math.max(0, (rNorm - coincidentCount) / rNorm);
      let numX = 0;
      let numY = 0;
      let denom = 0;
      for (const p of projected) {
        const d = Math.hypot(target.x - p.x, target.y - p.y);
        if (d >= eps) {
          const w = 1 / d;
          numX += p.x * w;
          numY += p.y * w;
          denom += w;
        }
      }
      if (denom <= 0) {
        converged = true;
        break;
      }
      const nextX = (1 - stepScale) * target.x + stepScale * (numX / denom);
      const nextY = (1 - stepScale) * target.y + stepScale * (numY / denom);
      const shift = Math.hypot(nextX - curX, nextY - curY);
      curX = nextX;
      curY = nextY;
      if (shift < toleranceDeg) {
        converged = true;
        break;
      }
      continue;
    }

    let numX = 0;
    let numY = 0;
    let denom = 0;
    for (const p of projected) {
      const d = Math.hypot(curX - p.x, curY - p.y);
      const w = 1 / Math.max(d, eps);
      numX += p.x * w;
      numY += p.y * w;
      denom += w;
    }

    const nextX = numX / denom;
    const nextY = numY / denom;
    const shift = Math.hypot(nextX - curX, nextY - curY);
    curX = nextX;
    curY = nextY;

    if (shift < toleranceDeg) {
      converged = true;
      break;
    }
  }

  return {
    lat: Math.max(-90, Math.min(90, curY)),
    lng: normalizeLng180(curX / cosLat),
    iterations,
    converged,
    method: 'weiszfeld-cosine-projected-median',
  };
}

/*
 * Portions adapted from Converge (https://github.com/Naman-Devnani/Converge),
 * commit 6cf85c4, MIT License, Copyright (c) 2026 Naman Devnani.
 * See docs/THIRD_PARTY_NOTICES.md.
 */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 50) return `${Math.round(meters)} m`;
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatEta(meters: number, speedMps?: number | null): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  const effectiveSpeedKmh =
    speedMps && Number.isFinite(speedMps) && speedMps > 0.5
      ? speedMps * 3.6
      : 5;
  const mins = (meters / 1000 / effectiveSpeedKmh) * 60;
  if (mins < 1) return '< 1 min';
  if (mins < 60) return `~${Math.round(mins)} min`;
  const hours = Math.floor(mins / 60);
  const remMins = Math.round(mins % 60);
  return remMins > 0 ? `~${hours}h ${remMins}m` : `~${hours}h`;
}
