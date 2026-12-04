import { apiClient } from '../../services/apiClient.js';

/**
 * Restores the current authenticated user from `GET /api/v1/auth/me`.
 *
 * @param {typeof apiClient} [client]
 * @returns {Promise<object>}
 */
export async function fetchCurrentUser(client = apiClient) {
  const response = await client.get('/auth/me');
  return response?.data?.user || null;
}

/**
 * Authenticates via `POST /api/v1/auth/login` with HttpOnly cookies + CSRF.
 *
 * @param {{ email: string, password: string }} credentials
 * @param {typeof apiClient} [client]
 * @returns {Promise<object>}
 */
export async function loginWithCredentials({ email, password }, client = apiClient) {
  const response = await client.post('/auth/login', { email, password });
  return response?.data?.user || null;
}

/**
 * Logs out the current session via `POST /api/v1/auth/logout`.
 *
 * @param {typeof apiClient} [client]
 * @returns {Promise<void>}
 */
export async function logoutCurrentSession(client = apiClient) {
  await client.post('/auth/logout');
}
