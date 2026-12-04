import { CSRF_COOKIE_NAME } from '../modules/auth/auth.cookies.js';
import {
  tokensMatchConstantTime,
  verifyCsrfTokenSignature,
} from '../modules/auth/csrf.utils.js';
import { AppError } from '../shared/AppError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isOriginAllowed(req, allowlist) {
  const origin = req.get('origin');
  if (origin) {
    return allowlist.has(origin);
  }

  const referer = req.get('referer');
  if (referer) {
    try {
      const parsed = new URL(referer);
      return allowlist.has(parsed.origin);
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Verifies Origin/Referer against the configured allowlist when present.
 *
 * @param {string[]} allowedOrigins
 */
export function createOriginCheckMiddleware(allowedOrigins = []) {
  const allowlist = new Set(allowedOrigins);

  return (req, _res, next) => {
    if (!isOriginAllowed(req, allowlist)) {
      return next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.'));
    }
    return next();
  };
}

/**
 * Enforces Signed Double-Submit CSRF protection + Origin/Referer verification
 * on state-changing HTTP methods (POST, PUT, PATCH, DELETE).
 *
 * @param {{ csrfSecret: string, allowedOrigins?: string[] }} options
 */
export function createCsrfProtectionMiddleware({ csrfSecret, allowedOrigins = [] } = {}) {
  const allowlist = new Set(allowedOrigins);

  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    if (!isOriginAllowed(req, allowlist)) {
      return next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.'));
    }

    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = req.get('x-csrf-token');

    if (
      !tokensMatchConstantTime(cookieToken, headerToken) ||
      !verifyCsrfTokenSignature(cookieToken, csrfSecret)
    ) {
      return next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF token.'));
    }

    return next();
  };
}
