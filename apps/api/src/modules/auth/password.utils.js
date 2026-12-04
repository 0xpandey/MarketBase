import bcrypt from 'bcrypt';
import { AppError } from '../../shared/AppError.js';

export const BCRYPT_COST_FACTOR = 12;
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_BYTES = 72;

/**
 * Validates plaintext password against the approved MarketPulse policy.
 * Never includes the password value in error messages.
 *
 * @param {unknown} plainPassword
 * @returns {string}
 */
export function validatePassword(plainPassword) {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
    throw new AppError(400, 'INVALID_PASSWORD', 'Password must be a non-empty string.');
  }

  if (plainPassword.trim().length === 0) {
    throw new AppError(400, 'INVALID_PASSWORD', 'Password must not be whitespace only.');
  }

  if (plainPassword.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(
      400,
      'INVALID_PASSWORD',
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
    );
  }

  if (Buffer.byteLength(plainPassword, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new AppError(
      400,
      'INVALID_PASSWORD',
      `Password must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes.`
    );
  }

  return plainPassword;
}

/**
 * Hashes a validated plaintext password using bcrypt with cost factor 12.
 *
 * @param {unknown} plainPassword
 * @returns {Promise<string>}
 */
export async function hashPassword(plainPassword) {
  const validated = validatePassword(plainPassword);
  return bcrypt.hash(validated, BCRYPT_COST_FACTOR);
}

/**
 * Verifies a plaintext password against a stored bcrypt hash.
 * Returns false for invalid/empty inputs without throwing or logging secrets.
 *
 * @param {unknown} plainPassword
 * @param {unknown} passwordHash
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(plainPassword, passwordHash) {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
    return false;
  }

  if (typeof passwordHash !== 'string' || passwordHash.length === 0) {
    return false;
  }

  if (Buffer.byteLength(plainPassword, 'utf8') > MAX_PASSWORD_BYTES) {
    return false;
  }

  return bcrypt.compare(plainPassword, passwordHash);
}
