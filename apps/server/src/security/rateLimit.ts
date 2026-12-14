/*
 * Portions adapted from Converge (https://github.com/Naman-Devnani/Converge),
 * commit 6cf85c4, MIT License, Copyright (c) 2026 Naman Devnani.
 * See docs/THIRD_PARTY_NOTICES.md.
 */
import rateLimit from 'express-rate-limit';

export type RateBucket = Map<string, { count: number; resetAt: number }>;

export function createSocketRateLimiter(windowMs = 60_000) {
  const buckets: RateBucket[] = [];

  function createBucket(): RateBucket {
    const b: RateBucket = new Map();
    buckets.push(b);
    return b;
  }

  function allow(bucket: RateBucket, key: string, maxRequests: number): boolean {
    const now = Date.now();
    const entry = bucket.get(key);
    if (entry && now < entry.resetAt) {
      if (entry.count >= maxRequests) return false;
      entry.count++;
      return true;
    }
    bucket.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const bucket of buckets) {
      for (const [key, entry] of bucket.entries()) {
        if (now >= entry.resetAt) bucket.delete(key);
      }
    }
  }, windowMs);
  sweep.unref();

  return {
    createBucket,
    allow,
    stop: () => clearInterval(sweep),
  };
}

export function createRestLimiters() {
  const standardLimit = rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'RATE_LIMITED', message: 'Too many requests, please slow down.' },
  });

  const inviteAndJoinLimit = rateLimit({
    windowMs: 60_000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'RATE_LIMITED', message: 'Too many room or invite requests, try again shortly.' },
  });

  return { standardLimit, inviteAndJoinLimit };
}
