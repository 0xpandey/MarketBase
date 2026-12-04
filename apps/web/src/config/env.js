/**
 * Validates a required HTTP(S) base URL environment variable.
 *
 * @param {string|undefined} value
 * @param {string} varName
 * @returns {string}
 */
function validateHttpUrl(value, varName) {
  if (!value || typeof value !== 'string' || !value.trim()) {
    throw new Error(
      `Missing required environment variable ${varName}. Check apps/web/.env against apps/web/.env.example.`
    );
  }

  const trimmed = value.trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${varName} "${value}": must be a valid http:// or https:// URL.`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid ${varName} "${value}": protocol must be http: or https:.`);
  }

  return trimmed;
}

/**
 * Parses and validates CRM frontend environment configuration.
 *
 * @param {Record<string, string|undefined>} [rawEnv]
 */
export function loadWebEnv(rawEnv = import.meta.env) {
  const apiBaseUrl = validateHttpUrl(rawEnv.VITE_API_BASE_URL, 'VITE_API_BASE_URL');
  const socketUrl = rawEnv.VITE_SOCKET_URL
    ? validateHttpUrl(rawEnv.VITE_SOCKET_URL, 'VITE_SOCKET_URL')
    : null;

  return Object.freeze({
    apiBaseUrl,
    socketUrl,
    mode: rawEnv.MODE || 'development',
  });
}
