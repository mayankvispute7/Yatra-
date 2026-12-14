import { describe, expect, it } from 'vitest';
import {
  classifyFreshness,
  computeGeometricMedian,
  effectiveDistanceMeters,
  formatDistance,
  haversineMeters,
  isPlausibleMove,
  locationUpdateSchema,
  createRoomSchema,
} from '../index.js';

describe('Geo utilities & freshness', () => {
  it('computes haversine distance accurately', () => {
    // Approx 111.19 km per degree latitude at equator
    const d = haversineMeters(0, 0, 1, 0);
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_000);
    expect(haversineMeters(12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);
  });

  it('computes accuracy-adjusted effective distance clamped at 0', () => {
    const raw = haversineMeters(12.9716, 77.5946, 12.9756, 77.5946); // ~444 m
    expect(effectiveDistanceMeters(12.9716, 77.5946, 100, 12.9756, 77.5946, 100)).toBeCloseTo(
      raw - 200,
      2,
    );
    expect(effectiveDistanceMeters(12.9716, 77.5946, 300, 12.9756, 77.5946, 300)).toBe(0);
  });

  it('classifies freshness states accurately', () => {
    const now = 1_000_000;
    expect(classifyFreshness(now - 5_000, now, true)).toBe('LIVE');
    expect(classifyFreshness(now - 20_000, now, true)).toBe('LIVE');
    expect(classifyFreshness(now - 25_000, now, true)).toBe('RECENT');
    expect(classifyFreshness(now - 90_000, now, true)).toBe('RECENT');
    expect(classifyFreshness(now - 120_000, now, true)).toBe('STALE');
    expect(classifyFreshness(now - 300_000, now, true)).toBe('STALE');
    expect(classifyFreshness(now - 305_000, now, true)).toBe('LOST');
    expect(classifyFreshness(now - 1_000, now, false)).toBe('NONE');
    expect(classifyFreshness(null, now, true)).toBe('NONE');
  });

  it('rejects physically implausible jumps (>200 km/h)', () => {
    const prev = { lat: 12.9716, lng: 77.5946, accuracy: 20, receivedAt: 100_000 };
    // ~11 km in 10 seconds = ~3960 km/h -> implausible
    const jump = { lat: 13.0716, lng: 77.5946, accuracy: 20, receivedAt: 110_000 };
    expect(isPlausibleMove(prev, jump, 200)).toBe(false);

    // ~100 m in 10 seconds = ~36 km/h -> plausible
    const normal = { lat: 12.9725, lng: 77.5946, accuracy: 20, receivedAt: 110_000 };
    expect(isPlausibleMove(prev, normal, 200)).toBe(true);
  });

  it('computes geometric median for normal, coincident, and outlier cases', () => {
    expect(computeGeometricMedian([])).toBeNull();

    // Coincident points
    const same = computeGeometricMedian([
      { lat: 12.97, lng: 77.59 },
      { lat: 12.97, lng: 77.59 },
    ]);
    expect(same?.lat).toBeCloseTo(12.97, 5);
    expect(same?.lng).toBeCloseTo(77.59, 5);
    expect(same?.converged).toBe(true);

    // Outlier resistance: 2 points at (12.97, 77.59) and 1 far away at (13.20, 77.80)
    // Geometric median must equal the majority cluster vertex (12.97, 77.59)
    const outlier = computeGeometricMedian([
      { lat: 12.97, lng: 77.59 },
      { lat: 12.97, lng: 77.59 },
      { lat: 13.2, lng: 77.8 },
    ]);
    expect(outlier).not.toBeNull();
    expect(outlier!.converged).toBe(true);
    expect(outlier!.lat).toBeCloseTo(12.97, 4);
    expect(outlier!.lng).toBeCloseTo(77.59, 4);

    // Symmetric square -> center
    const square = computeGeometricMedian([
      { lat: 12.9, lng: 77.5 },
      { lat: 12.9, lng: 77.7 },
      { lat: 13.1, lng: 77.5 },
      { lat: 13.1, lng: 77.7 },
    ]);
    expect(square!.lat).toBeCloseTo(13.0, 3);
    expect(square!.lng).toBeCloseTo(77.6, 3);
    expect(square!.method).toBe('weiszfeld-cosine-projected-median');

    // Invalid coordinates are filtered out cleanly
    const filtered = computeGeometricMedian([
      { lat: Number.NaN, lng: 77.5 },
      { lat: 99, lng: 77.5 },
      { lat: 12.97, lng: 77.59 },
      { lat: 12.99, lng: 77.61 },
    ]);
    expect(filtered).not.toBeNull();
    expect(filtered!.lat).toBeGreaterThan(12.96);

    // Antimeridian (+/-180 longitude boundary) -> midpoint near 180, NOT 0
    const antimeridian = computeGeometricMedian([
      { lat: 10, lng: 179.5 },
      { lat: 10, lng: -179.5 },
    ]);
    expect(antimeridian).not.toBeNull();
    expect(Math.abs(antimeridian!.lng)).toBeGreaterThan(179);
  });

  it('formats distances cleanly without claiming arrival', () => {
    expect(formatDistance(15)).toBe('15 m');
    expect(formatDistance(425)).toBe('430 m');
    expect(formatDistance(2450)).toBe('2.5 km');
  });
});

describe('Zod validation schemas', () => {
  it('validates room creation and location updates', () => {
    const validRoom = createRoomSchema.safeParse({
      name: 'Coorg Road Trip',
      hostDisplayName: 'Aarav',
      ttlHours: 12,
      radarThresholdMeters: 5000,
    });
    expect(validRoom.success).toBe(true);

    const badTtl = createRoomSchema.safeParse({
      name: 'Trip',
      hostDisplayName: 'Aarav',
      ttlHours: 99,
    });
    expect(badTtl.success).toBe(false);

    const badLoc = locationUpdateSchema.safeParse({
      lat: 95,
      lng: 77.5,
      accuracy: 10,
      clientTimestamp: Date.now(),
    });
    expect(badLoc.success).toBe(false);
  });
});
