import crypto from 'node:crypto';

export const REFRESH_TOKEN_BYTES = 48;
const OPAQUE_REFRESH_TOKEN_REGEX = /^[a-f0-9]{96}$/;

/**
 * Generates a cryptographically secure 48-byte (96-char hex) opaque refresh token.
 * Never log or persist the returned raw token.
 *
 * @returns {string}
 */
export function generateOpaqueRefreshToken() {
  return crypto.randomBytes(REFRESH_TOKEN_BYTES).toString('hex');
}

/**
 * Validates that a candidate refresh token matches the expected 96-char hex format.
 *
 * @param {unknown} rawToken
 * @returns {boolean}
 */
export function isValidOpaqueRefreshTokenFormat(rawToken) {
  return typeof rawToken === 'string' && OPAQUE_REFRESH_TOKEN_REGEX.test(rawToken);
}

/**
 * Computes the SHA-256 hex digest of an opaque refresh token for database storage/lookup.
 *
 * @param {string} rawToken
 * @returns {string}
 */
export function hashRefreshToken(rawToken) {
  if (typeof rawToken !== 'string' || !rawToken) {
    throw new Error('Refresh token must be a non-empty string.');
  }

  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
