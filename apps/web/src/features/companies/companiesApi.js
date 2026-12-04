import { apiClient } from '../../services/apiClient.js';

/**
 * Fetches paginated, filtered, and sorted companies.
 */
export async function listCompanies(params = {}, client = apiClient) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  const path = query ? `/companies?${query}` : '/companies';
  const res = await client.get(path);
  return {
    companies: res?.data?.companies || [],
    meta: res?.meta || { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

/**
 * Fetches a single company by ID.
 */
export async function getCompany(id, client = apiClient) {
  const res = await client.get(`/companies/${id}`);
  return res?.data?.company || null;
}

/**
 * Creates a new company.
 */
export async function createCompany(payload, client = apiClient) {
  const res = await client.post('/companies', payload);
  return res?.data?.company || null;
}

/**
 * Updates permitted fields on an existing company.
 */
export async function updateCompany(id, payload, client = apiClient) {
  const res = await client.patch(`/companies/${id}`, payload);
  return res?.data?.company || null;
}

/**
 * Soft-archives a company (Admin and Sales Manager only).
 */
export async function archiveCompany(id, client = apiClient) {
  const res = await client.delete(`/companies/${id}`);
  return res?.data?.company || null;
}

/**
 * Fetches paginated activity timeline for a company.
 */
export async function listCompanyActivities(id, params = {}, client = apiClient) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  const path = query ? `/companies/${id}/activities?${query}` : `/companies/${id}/activities`;
  const res = await client.get(path);
  return {
    activities: res?.data?.activities || [],
    meta: res?.meta || { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

/**
 * Deterministically recalculates a company's intentScore and intentLevel (Admin / Sales Manager).
 */
export async function recalculateCompanyIntent(id, client = apiClient) {
  const res = await client.post(`/companies/${id}/intent/recalculate`, {});
  return res?.data || null;
}
