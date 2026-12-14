import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_WEB_URL: z.string().optional().default(''),
  API_BASE_URL: z.string().default('http://localhost:4000'),
  SOCKET_PATH: z.string().default('/socket.io'),

  ROOM_DEFAULT_TTL_HOURS: z.coerce.number().int().min(4).max(24).default(12),
  ROOM_MAX_PARTICIPANTS: z.coerce.number().int().min(2).max(50).default(50),
  ROOM_IDLE_CLEANUP_MINUTES: z.coerce.number().int().min(1).max(240).default(30),
  PARTICIPANT_RECONNECT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(60).default(5),

  LOCATION_BROADCAST_INTERVAL_MS: z.coerce.number().int().min(500).max(30000).default(3000),
  RADAR_DEFAULT_THRESHOLD_METERS: z.coerce.number().int().min(500).max(50000).default(5000),
  RADAR_EVALUATION_INTERVAL_MS: z.coerce.number().int().min(500).max(60000).default(5000),
  RADAR_RAISE_DWELL_SECONDS: z.coerce.number().int().min(1).max(600).default(60),
  RADAR_CLEAR_DWELL_SECONDS: z.coerce.number().int().min(1).max(600).default(30),
  RADAR_MAX_ACCURACY_METERS: z.coerce.number().int().min(50).max(5000).default(1000),
  RADAR_MAX_FIX_AGE_SECONDS: z.coerce.number().int().min(10).max(600).default(180),
  RADAR_MAX_SPEED_KMH: z.coerce.number().int().min(20).max(1000).default(200),

  VENUE_PROVIDER: z.enum(['overpass', 'google', 'none']).default('overpass'),
  VENUE_PROVIDER_API_KEY: z.string().optional().default(''),
  GOOGLE_PLACES_POLICY_APPROVED: z
    .enum(['true', 'false'])
    .optional()
    .default('false'),
  OVERPASS_ENDPOINT: z.string().url().default('https://overpass-api.de/api/interpreter'),
  OVERPASS_FALLBACK_ENDPOINT: z
    .string()
    .url()
    .default('https://overpass.kumi.systems/api/interpreter'),
  OVERPASS_USER_AGENT: z
    .string()
    .min(5)
    .default('YatraTogether/0.1 (contact@yatra.example)'),
});

export type AppEnv = z.infer<typeof envSchema> & {
  allowedOrigins: string[];
  publicWebUrl: string;
};

export function loadEnv(overrides: Partial<Record<string, string>> = {}): AppEnv {
  const merged = { ...process.env, ...overrides };
  const parsed = envSchema.safeParse(merged);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const allowedOrigins = parsed.data.WEB_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (parsed.data.NODE_ENV === 'production' && allowedOrigins.length === 0) {
    throw new Error('Invalid environment configuration: WEB_ORIGIN must be set in production');
  }

  const publicWebUrl = (
    parsed.data.PUBLIC_WEB_URL.trim() ||
    allowedOrigins[0] ||
    'http://localhost:5173'
  ).replace(/\/+$/, '');

  return {
    ...parsed.data,
    allowedOrigins,
    publicWebUrl,
  };
}
