/*
 * Portions adapted from Converge (https://github.com/Naman-Devnani/Converge),
 * commit 6cf85c4, MIT License, Copyright (c) 2026 Naman Devnani.
 * See docs/THIRD_PARTY_NOTICES.md.
 */
import helmet from 'helmet';
import type { RequestHandler } from 'express';
import type { AppEnv } from '../config/env.js';

export function createSecurityMiddleware(env: AppEnv): RequestHandler {
  const isProd = env.NODE_ENV === 'production';

  return helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': [
          "'self'",
          'data:',
          'blob:',
          'https://tiles.openfreemap.org',
          'https://server.arcgisonline.com',
          'https://*.basemaps.cartocdn.com',
        ],
        'connect-src': [
          "'self'",
          ...env.allowedOrigins,
          'https://tiles.openfreemap.org',
          'https://server.arcgisonline.com',
          'https://*.basemaps.cartocdn.com',
          'ws:',
          'wss:',
        ],
        'worker-src': ["'self'", 'blob:'],
        'object-src': ["'none'"],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': isProd ? [] : null,
      },
    },
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginEmbedderPolicy: false,
  });
}

export function isOriginAllowed(origin: string | undefined, env: AppEnv): boolean {
  if (!origin) {
    // Allow non-browser / same-origin / test socket clients without an Origin header
    // when not in strict browser-only cross-origin situations, or check env.
    return env.NODE_ENV !== 'production';
  }
  return env.allowedOrigins.includes(origin);
}
