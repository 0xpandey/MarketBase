import crypto from 'node:crypto';
import { AppError } from '../../shared/AppError.js';
import { VALID_USER_ROLES } from '../users/user.model.js';

export const JWT_ALGORITHM = 'HS256';
export const DEFAULT_ACCESS_TOKEN_EXPIRES_IN_SECONDS = 15 * 60;
const MIN_SECRET_LENGTH = 32;
const VALID_ROLE_SET = new Set(VALID_USER_ROLES);

function assertValidSecret(secret) {
  if (typeof secret !== 'string' || secret.trim().length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT access secret must be configured as a string of at least ${MIN_SECRET_LENGTH} characters.`
    );
  }
}

function base64UrlEncode(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buffer.toString('base64url');
}

function base64UrlDecodeToJson(segment) {
  try {
    const jsonString = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function signHmacSha256(signingInput, secret) {
  return crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');
}

/**
 * Signs an HS256 JWT access token with normalized Unix-second timestamps.
 * Never logs tokens or secrets.
 *
 * @param {{ sub: string, role: string }} claims
 * @param {{ secret: string, expiresInSeconds?: number, nowSec?: number }} options
 * @returns {string}
 */
export function signAccessToken(
  { sub, role },
  { secret, expiresInSeconds = DEFAULT_ACCESS_TOKEN_EXPIRES_IN_SECONDS, nowSec } = {}
) {
  assertValidSecret(secret);

  if (typeof sub !== 'string' || !sub.trim()) {
    throw new AppError(400, 'INVALID_TOKEN_CLAIMS', 'JWT subject (sub) must be a non-empty string.');
  }

  if (typeof role !== 'string' || !VALID_ROLE_SET.has(role)) {
    throw new AppError(400, 'INVALID_TOKEN_CLAIMS', 'JWT role claim is invalid.');
  }

  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0) {
    throw new Error('JWT expiresInSeconds must be a positive integer.');
  }

  const iat = nowSec !== undefined ? Math.floor(nowSec) : Math.floor(Date.now() / 1000);
  const exp = iat + expiresInSeconds;

  const headerSegment = base64UrlEncode(JSON.stringify({ alg: JWT_ALGORITHM, typ: 'JWT' }));
  const payloadSegment = base64UrlEncode(JSON.stringify({ sub: sub.trim(), role, iat, exp }));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signatureSegment = signHmacSha256(signingInput, secret);

  return `${signingInput}.${signatureSegment}`;
}

/**
 * Verifies an HS256 JWT access token, strictly enforcing algorithm, signature,
 * required claims, and expiration. Never trusts untrusted header `alg`.
 *
 * @param {string} token
 * @param {{ secret: string, nowSec?: number }} options
 * @returns {{ sub: string, role: string, iat: number, exp: number }}
 */
export function verifyAccessToken(token, { secret, nowSec } = {}) {
  assertValidSecret(secret);

  if (typeof token !== 'string' || !token.trim()) {
    throw new AppError(401, 'UNAUTHORIZED', 'Access token is missing.');
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token format.');
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const header = base64UrlDecodeToJson(headerSegment);
  if (!header || header.alg !== JWT_ALGORITHM || (header.typ !== undefined && header.typ !== 'JWT')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token header.');
  }

  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expectedSignature = signHmacSha256(signingInput, secret);

  const actualSigBuf = Buffer.from(signatureSegment, 'utf8');
  const expectedSigBuf = Buffer.from(expectedSignature, 'utf8');
  if (
    actualSigBuf.length !== expectedSigBuf.length ||
    !crypto.timingSafeEqual(actualSigBuf, expectedSigBuf)
  ) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token signature.');
  }

  const payload = base64UrlDecodeToJson(payloadSegment);
  if (
    !payload ||
    typeof payload.sub !== 'string' ||
    !payload.sub.trim() ||
    typeof payload.role !== 'string' ||
    !VALID_ROLE_SET.has(payload.role) ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.exp)
  ) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token claims.');
  }

  const currentSec = nowSec !== undefined ? Math.floor(nowSec) : Math.floor(Date.now() / 1000);
  if (payload.exp <= currentSec) {
    throw new AppError(401, 'TOKEN_EXPIRED', 'Access token has expired.');
  }

  return {
    sub: payload.sub,
    role: payload.role,
    iat: payload.iat,
    exp: payload.exp,
  };
}
