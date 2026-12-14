export const ROOM_MAX_PARTICIPANTS = 50;
export const ROOM_MIN_PARTICIPANTS = 2;
export const ROOM_ALLOWED_TTL_HOURS = [4, 12, 24] as const;
export const ROOM_DEFAULT_TTL_HOURS = 12;
export const ROOM_IDLE_CLEANUP_MS = 30 * 60 * 1000;
export const PARTICIPANT_RECONNECT_WINDOW_MS = 5 * 60 * 1000;

export const CONSENT_VERSION = '1.0';

export const LOCATION_UPDATE_MIN_INTERVAL_MS = 3_000;
export const LOCATION_BROADCAST_INTERVAL_MS = 3_000;
export const LOCATION_MOVE_THRESHOLD_METERS = 25;
export const LOCATION_PERIODIC_UPDATE_MS = 10_000;

export const LOCATION_FRESHNESS_THRESHOLDS_MS = {
  LIVE_MAX_MS: 20_000,
  RECENT_MAX_MS: 90_000,
  STALE_MAX_MS: 300_000,
} as const;

export const RADAR_ALLOWED_THRESHOLDS_METERS = [4000, 5000] as const;

export const RADAR_DEFAULTS = {
  thresholdMeters: 5000,
  recoveryFactor: 0.9,
  raiseDwellMs: 60_000,
  clearDwellMs: 30_000,
  minQualifyingFixes: 2,
  maxAccuracyMeters: 1000,
  maxFixAgeMs: 180_000,
  evaluationIntervalMs: 5_000,
  maxPlausibleSpeedKmh: 200,
  mainGroupStabilityMs: 15_000,
} as const;

export const PHOTO_LIMITS = {
  maxBytes: 2 * 1024 * 1024, // 2 MB upload limit
  outputSizePx: 256,
  maxInputDimensionPx: 4096,
} as const;

export const PARTICIPANT_COLORS = [
  '#2563eb', // Cobalt blue
  '#059669', // Emerald
  '#d97706', // Amber
  '#dc2626', // Crimson
  '#7c3aed', // Violet
  '#db2777', // Rose
  '#0891b2', // Cyan
  '#4f46e5', // Indigo
  '#0d9488', // Teal
  '#ea580c', // Terracotta
] as const;
