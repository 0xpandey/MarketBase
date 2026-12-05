import { apiClient } from '../../services/apiClient.js';

/**
 * Lists users from `GET /api/v1/users` with pagination and filters.
 *
 * @param {{
 *   search?: string,
 *   role?: string,
 *   isActive?: string | boolean,
 *   sort?: string,
 *   page?: number,
 *   limit?: number
 * }} [params]
 * @param {typeof apiClient} [client]
 */
export async function listUsers(params = {}, client = apiClient) {
  const searchParams = new URLSearchParams();

  if (params.search) {
    searchParams.set('search', params.search);
  }
  if (params.role) {
    searchParams.set('role', params.role);
  }
  if (params.isActive !== undefined && params.isActive !== '') {
    searchParams.set('isActive', String(params.isActive));
  }
  if (params.sort) {
    searchParams.set('sort', params.sort);
  }
  if (params.page) {
    searchParams.set('page', String(params.page));
  }
  if (params.limit) {
    searchParams.set('limit', String(params.limit));
  }

  const query = searchParams.toString();
  const path = query ? `/users?${query}` : '/users';
  const response = await client.get(path);

  return {
    users: response?.data?.users || [],
    meta: response?.meta || { page: 1, limit: 20, total: 0, totalPages: 0 },
  };
}

/**
 * Provisions a new user via `POST /api/v1/users` (Admin only).
 *
 * @param {{ name: string, email: string, password: string, role: string }} payload
 * @param {typeof apiClient} [client]
 */
export async function createUser({ name, email, password, role }, client = apiClient) {
  const response = await client.post('/users', { name, email, password, role });
  return response?.data?.user || null;
}

/**
 * Updates a user's role or active status via `PATCH /api/v1/users/:id` (Admin only).
 *
 * @param {string} userId
 * @param {{ role?: string, isActive?: boolean }} payload
 * @param {typeof apiClient} [client]
 */
export async function updateUser(userId, payload, client = apiClient) {
  const response = await client.patch(`/users/${userId}`, payload);
  return response?.data?.user || null;
}
