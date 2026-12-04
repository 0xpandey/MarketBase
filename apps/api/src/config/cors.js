import cors from 'cors';
import { AppError } from '../shared/AppError.js';

/**
 * Creates strict CORS middleware from an explicit origin allowlist.
 *
 * @param {string[]} allowedOrigins
 * @param {{ credentials?: boolean }} [options]
 */
export function createCorsMiddleware(allowedOrigins, { credentials = true } = {}) {
  const allowlist = new Set(allowedOrigins);

  return cors({
    origin(origin, callback) {
      // Allow non-browser / same-origin requests without an Origin header.
      if (!origin) {
        return callback(null, true);
      }

      if (allowlist.has(origin)) {
        return callback(null, true);
      }

      return callback(
        new AppError(403, 'CORS_ORIGIN_DENIED', 'Origin is not allowed by CORS policy.')
      );
    },
    credentials: Boolean(credentials),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
  });
}
