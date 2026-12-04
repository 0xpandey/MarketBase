import crypto from 'node:crypto';

const MIN_SECRET_LENGTH = 32;
const NONCE_BYTES = 32;
const HEX_64_REGEX = /^[a-f0-9]{64}$/;

function assertValidCsrfSecret(secret) {
  if (typeof secret !== 'string' || secret.trim().length < MIN_SECRET_LENGTH) {
    throw new Error(
      `CSRF secret must be configured as a string of at least ${MIN_SECRET_LENGTH} characters.`
    );
  }
}

function signNonce(nonce, csrfSecret) {
  return crypto.createHmac('sha256', csrfSecret).update(nonce).digest('hex');
}

/**
 * Generates an HMAC-SHA256 signed Double-Submit CSRF token: `{nonce}.{hmac}`.
 *
 * @param {string} csrfSecret
 * @returns {string}
 */
export function generateCsrfToken(csrfSecret) {
  assertValidCsrfSecret(csrfSecret);
  const nonce = crypto.randomBytes(NONCE_BYTES).toString('hex');
  const signature = signNonce(nonce, csrfSecret);
  return `${nonce}.${signature}`;
}

/**
 * Compares two strings in constant time.
 *
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function tokensMatchConstantTime(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0) {
    return false;
  }

  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }

  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies that a CSRF token matches the `{nonce}.{hmac}` format and valid HMAC-SHA256 signature.
 *
 * @param {unknown} token
 * @param {string} csrfSecret
 * @returns {boolean}
 */
export function verifyCsrfTokenSignature(token, csrfSecret) {
  assertValidCsrfSecret(csrfSecret);

  if (typeof token !== 'string' || !token) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }

  const [nonce, providedSignature] = parts;
  if (!HEX_64_REGEX.test(nonce) || !HEX_64_REGEX.test(providedSignature)) {
    return false;
  }

  const expectedSignature = signNonce(nonce, csrfSecret);
  return tokensMatchConstantTime(providedSignature, expectedSignature);
}
