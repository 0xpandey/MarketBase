export const ACCESS_TOKEN_COOKIE_NAME = 'mp_access_token';
export const REFRESH_TOKEN_COOKIE_NAME = 'mp_refresh_token';
export const CSRF_COOKIE_NAME = 'mp_csrf';

/**
 * Returns approved HttpOnly cookie options for `mp_access_token`.
 *
 * @param {{ isProduction?: boolean, maxAgeMs?: number }} [options]
 */
export function getAccessTokenCookieOptions({
  isProduction = false,
  maxAgeMs = 15 * 60 * 1000,
} = {}) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isProduction),
    path: '/api/v1',
    maxAge: maxAgeMs,
  };
}

/**
 * Returns matching cookie options for clearing `mp_access_token`.
 *
 * @param {{ isProduction?: boolean }} [options]
 */
export function getAccessTokenClearCookieOptions({ isProduction = false } = {}) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isProduction),
    path: '/api/v1',
  };
}

/**
 * Returns approved HttpOnly cookie options for `mp_refresh_token` scoped to `/api/v1/auth`.
 *
 * @param {{ isProduction?: boolean, maxAgeMs?: number }} [options]
 */
export function getRefreshTokenCookieOptions({
  isProduction = false,
  maxAgeMs = 7 * 24 * 60 * 60 * 1000,
} = {}) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isProduction),
    path: '/api/v1/auth',
    maxAge: maxAgeMs,
  };
}

/**
 * Returns matching cookie options for clearing `mp_refresh_token`.
 *
 * @param {{ isProduction?: boolean }} [options]
 */
export function getRefreshTokenClearCookieOptions({ isProduction = false } = {}) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isProduction),
    path: '/api/v1/auth',
  };
}

/**
 * Returns approved readable cookie options for `mp_csrf`.
 *
 * @param {{ isProduction?: boolean }} [options]
 */
export function getCsrfCookieOptions({ isProduction = false } = {}) {
  return {
    httpOnly: false,
    sameSite: 'lax',
    secure: Boolean(isProduction),
    path: '/',
  };
}
