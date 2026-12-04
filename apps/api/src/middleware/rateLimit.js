import { AppError } from '../shared/AppError.js';

/**
 * Creates a lightweight in-memory fixed-window rate limiter middleware.
 *
 * @param {{
 *   windowMs: number,
 *   max: number,
 *   message?: string,
 *   keyGenerator?: (req: import('express').Request) => string
 * }} options
 */
export function createRateLimiter({
  windowMs,
  max,
  message = 'Too many requests. Please try again later.',
  keyGenerator = (req) => req.ip || 'unknown',
} = {}) {
  if (!Number.isInteger(windowMs) || windowMs <= 0) {
    throw new Error('createRateLimiter requires a positive integer windowMs.');
  }

  if (!Number.isInteger(max) || max <= 0) {
    throw new Error('createRateLimiter requires a positive integer max.');
  }

  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const key = keyGenerator(req);

    // Opportunistically prune expired entries if the map grows.
    if (hits.size > 1000) {
      for (const [entryKey, entry] of hits.entries()) {
        if (entry.resetAt <= now) {
          hits.delete(entryKey);
        }
      }
    }

    let record = hits.get(key);
    if (!record || record.resetAt <= now) {
      record = { count: 0, resetAt: now + windowMs };
      hits.set(key, record);
    }

    record.count += 1;

    const remaining = Math.max(0, max - record.count);
    const resetSeconds = Math.ceil((record.resetAt - now) / 1000);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(record.resetAt / 1000)));

    if (record.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, resetSeconds)));
      return next(new AppError(429, 'RATE_LIMITED', message));
    }

    return next();
  };
}
