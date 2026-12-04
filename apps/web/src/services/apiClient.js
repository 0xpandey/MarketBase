import { loadWebEnv } from '../config/env.js';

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
 * Creates a centralized Fetch-based API client with cookie credentials and normalized errors.
 *
 * @param {{ baseUrl?: string, fetchImpl?: typeof fetch }} [options]
 */
export function createApiClient({ baseUrl, fetchImpl = globalThis.fetch } = {}) {
  const resolveBaseUrl = () => {
    if (baseUrl) {
      return baseUrl.replace(/\/+$/, '');
    }
    return loadWebEnv().apiBaseUrl;
  };

  /**
   * @param {string} path
   * @param {{ method?: string, body?: unknown, headers?: Record<string, string>, signal?: AbortSignal }} [options]
   */
  async function request(path, { method = 'GET', body, headers = {}, signal } = {}) {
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

    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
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

  return {
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
    patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
    put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  };
}

export const apiClient = createApiClient();
