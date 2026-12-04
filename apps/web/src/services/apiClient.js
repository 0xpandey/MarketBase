import { loadWebEnv } from '../config/env.js';
import {
  WebLocksUnavailableError,
  createAuthRefreshCoordinator,
} from './authRefreshCoordinator.js';

export const CSRF_COOKIE_NAME = 'mp_csrf';
export const CSRF_HEADER_NAME = 'X-CSRF-Token';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const AUTH_NO_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/csrf-token',
]);

/**
 * Returns true only when an error represents an actual authentication/session
 * failure (401) rather than a transient network, timeout, or 5xx server failure.
 *
 * @param {unknown} err
 * @returns {boolean}
 */
function shouldClearSessionOnError(err) {
  return err instanceof ApiClientError && err.status === 401;
}

/**
 * Normalized error returned by the CRM API client.
 */
export class ApiClientError extends Error {
  /**
   * @param {{ status: number, code: string, message: string, details?: unknown, requestId?: string }} params
   */
  constructor({ status, code, message, details = undefined, requestId = undefined }) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

/**
 * Reads the readable `mp_csrf` cookie value from `document.cookie`.
 * Never reads or stores access or refresh tokens.
 *
 * @param {string} [cookieString]
 * @returns {string | null}
 */
export function readCsrfCookie(
  cookieString = typeof document !== 'undefined' ? document.cookie : ''
) {
  if (!cookieString || typeof cookieString !== 'string') {
    return null;
  }

  const pairs = cookieString.split(';');
  const prefix = `${CSRF_COOKIE_NAME}=`;
  for (const rawPair of pairs) {
    const trimmed = rawPair.trim();
    if (trimmed.startsWith(prefix)) {
      const rawValue = trimmed.slice(prefix.length);
      if (!rawValue) {
        return null;
      }
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }

  return null;
}

/**
 * Safely parses a Fetch Response body as JSON when applicable.
 *
 * @param {Response} response
 * @returns {Promise<{ isJson: boolean, data: unknown }>}
 */
async function safeParseBody(response) {
  if (response.status === 204) {
    return { isJson: true, data: null };
  }

  const contentType = response.headers?.get?.('content-type') || '';
  const text = await response.text();
  if (!text) {
    return { isJson: true, data: null };
  }

  if (contentType.includes('application/json')) {
    try {
      return { isJson: true, data: JSON.parse(text) };
    } catch {
      return { isJson: false, data: null };
    }
  }

  try {
    return { isJson: true, data: JSON.parse(text) };
  } catch {
    return { isJson: false, data: null };
  }
}

/**
 * Creates a centralized Fetch-based API client with `credentials: 'include'`,
 * Signed Double-Submit `X-CSRF-Token` handling, and Web Locks-coordinated 401 refresh.
 *
 * @param {{
 *   baseUrl?: string,
 *   fetchImpl?: typeof fetch,
 *   refreshCoordinator?: ReturnType<typeof createAuthRefreshCoordinator>,
 *   getCookieString?: () => string,
 *   now?: () => number
 * }} [options]
 */
export function createApiClient({
  baseUrl,
  fetchImpl = (...args) => globalThis.fetch(...args),
  refreshCoordinator = createAuthRefreshCoordinator(),
  getCookieString = () => (typeof document !== 'undefined' ? document.cookie : ''),
} = {}) {
  let onSessionExpiredHandler = null;

  const resolveBaseUrl = () => {
    if (baseUrl) {
      return baseUrl.replace(/\/+$/, '');
    }
    return loadWebEnv().apiBaseUrl;
  };

  function setOnSessionExpired(handler) {
    onSessionExpiredHandler = typeof handler === 'function' ? handler : null;
  }

  async function rawFetch(normalizedPath, { method = 'GET', body, headers = {}, signal } = {}) {
    let resolvedBase;
    try {
      resolvedBase = resolveBaseUrl();
    } catch (err) {
      throw new ApiClientError({
        status: 0,
        code: 'CONFIG_ERROR',
        message: err.message,
      });
    }

    const url = `${resolvedBase}${normalizedPath}`;
    const requestHeaders = {
      Accept: 'application/json',
      ...headers,
    };

    const fetchOptions = {
      method,
      credentials: 'include',
      headers: requestHeaders,
      signal,
    };

    if (body !== undefined) {
      requestHeaders['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetchImpl(url, fetchOptions);
    } catch {
      throw new ApiClientError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the server. Please check your connection and try again.',
      });
    }

    const { isJson, data } = await safeParseBody(response);

    if (!response.ok) {
      const apiError = isJson && data && typeof data === 'object' ? data.error : null;
      const isServerError = response.status >= 500;

      throw new ApiClientError({
        status: response.status,
        code: apiError?.code || (isServerError ? 'SERVER_ERROR' : 'REQUEST_FAILED'),
        message: isServerError
          ? 'A server error occurred. Please try again later.'
          : apiError?.message || `Request failed with status ${response.status}.`,
        details: isServerError ? undefined : apiError?.details,
        requestId: apiError?.requestId,
      });
    }

    if (!isJson) {
      throw new ApiClientError({
        status: response.status,
        code: 'INVALID_RESPONSE',
        message: 'Received an unexpected non-JSON response from the server.',
      });
    }

    return data;
  }

  async function ensureCsrfToken() {
    const existing = readCsrfCookie(getCookieString());
    if (existing) {
      return existing;
    }

    const res = await rawFetch('/auth/csrf-token', { method: 'GET' });
    const fromBody = res?.data?.csrfToken;
    if (typeof fromBody === 'string' && fromBody) {
      return fromBody;
    }

    return readCsrfCookie(getCookieString());
  }

  async function verifySessionWithBackend() {
    try {
      // Uses rawFetch directly so session verification never re-enters the refresh coordinator.
      await rawFetch('/auth/me', { method: 'GET' });
      return 'VALID';
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401 && err.code === 'TOKEN_EXPIRED') {
        return 'EXPIRED';
      }
      throw err;
    }
  }

  async function performRefresh() {
    const csrfToken = await ensureCsrfToken();
    const headers = csrfToken ? { [CSRF_HEADER_NAME]: csrfToken } : {};
    await rawFetch('/auth/refresh', { method: 'POST', headers });
  }

  /**
   * @param {string} path
   * @param {{ method?: string, body?: unknown, headers?: Record<string, string>, signal?: AbortSignal, _retried?: boolean }} [options]
   */
  async function request(
    path,
    { method = 'GET', body, headers = {}, signal, _retried = false } = {}
  ) {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const upperMethod = method.toUpperCase();
    const requestHeaders = { ...headers };

    if (STATE_CHANGING_METHODS.has(upperMethod) && !requestHeaders[CSRF_HEADER_NAME]) {
      const csrfToken = await ensureCsrfToken();
      if (csrfToken) {
        requestHeaders[CSRF_HEADER_NAME] = csrfToken;
      }
    }

    try {
      return await rawFetch(normalizedPath, {
        method: upperMethod,
        body,
        headers: requestHeaders,
        signal,
      });
    } catch (err) {
      const isTokenExpired =
        err instanceof ApiClientError &&
        err.status === 401 &&
        err.code === 'TOKEN_EXPIRED' &&
        !AUTH_NO_REFRESH_PATHS.has(normalizedPath) &&
        !_retried;

      if (isTokenExpired) {
        try {
          await refreshCoordinator.coordinateRefresh(verifySessionWithBackend, performRefresh);
        } catch (refreshErr) {
          const normalizedErr =
            refreshErr instanceof WebLocksUnavailableError
              ? new ApiClientError({
                  status: 401,
                  code: refreshErr.code,
                  message: refreshErr.message,
                })
              : refreshErr;

          if (shouldClearSessionOnError(normalizedErr)) {
            onSessionExpiredHandler?.(normalizedErr);
          }
          throw normalizedErr;
        }

        // Retry once with fresh HttpOnly cookies (and updated CSRF header if state-changing)
        const retryHeaders = { ...headers };
        if (STATE_CHANGING_METHODS.has(upperMethod)) {
          const freshCsrf = readCsrfCookie(getCookieString());
          if (freshCsrf) {
            retryHeaders[CSRF_HEADER_NAME] = freshCsrf;
          }
        }

        return rawFetch(normalizedPath, {
          method: upperMethod,
          body,
          headers: retryHeaders,
          signal,
        });
      }

      if (
        err instanceof ApiClientError &&
        err.status === 401 &&
        (err.code === 'TOKEN_REUSE_DETECTED' || err.code === 'TOKEN_INVALIDATED')
      ) {
        onSessionExpiredHandler?.(err);
      }

      throw err;
    }
  }

  return {
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
    patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
    put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
    setOnSessionExpired,
    refreshCoordinator,
  };
}

export const apiClient = createApiClient();
