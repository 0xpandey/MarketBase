export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_BYTES = 72;

/**
 * Computes UTF-8 byte length of a string in browser/Node environments.
 *
 * @param {string} value
 * @returns {number}
 */
export function getUtf8ByteLength(value) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return new Blob([value]).size;
}

/**
 * Validates a password against the backend policy (12 chars min, 72 UTF-8 bytes max,
 * non-whitespace-only). Returns an error message string or null if valid.
 *
 * @param {string} password
 * @param {string} [label]
 * @returns {string | null}
 */
export function validatePasswordPolicy(password, label = 'Password') {
  if (typeof password !== 'string' || password.length === 0) {
    return `${label} is required.`;
  }

  if (password.trim().length === 0) {
    return `${label} must not be whitespace only.`;
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return `${label} must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }

  if (getUtf8ByteLength(password) > MAX_PASSWORD_BYTES) {
    return `${label} must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes.`;
  }

  return null;
}
