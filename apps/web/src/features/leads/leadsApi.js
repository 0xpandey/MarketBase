import { apiClient } from '../../services/apiClient.js';

/**
 * Fetches paginated leads and pipeline stage counts.
 */
export async function listLeads(params = {}, client = apiClient) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  const path = query ? `/leads?${query}` : '/leads';
  const res = await client.get(path);
  return {
    leads: res?.data?.leads || [],
    stageCounts: res?.data?.stageCounts || {},
    meta: res?.meta || { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

/**
 * Fetches a single lead by ID.
 */
export async function getLead(id, client = apiClient) {
  const res = await client.get(`/leads/${id}`);
  return res?.data?.lead || null;
}

/**
 * Creates a new CRM lead.
 */
export async function createLead(payload, client = apiClient) {
  const res = await client.post('/leads', payload);
  return res?.data?.lead || null;
}

/**
 * Updates permitted fields on an existing lead.
 */
export async function updateLead(id, payload, client = apiClient) {
  const res = await client.patch(`/leads/${id}`, payload);
  return res?.data?.lead || null;
}

/**
 * Transitions a lead to a valid next pipeline stage.
 */
export async function transitionLeadStatus(id, payload, client = apiClient) {
  const res = await client.patch(`/leads/${id}/status`, payload);
  return res?.data?.lead || null;
}

/**
 * Links and verifies an existing valid Company (and optional Contact) onto a Lead.
 */
export async function linkLeadCompany(id, payload, client = apiClient) {
  const res = await client.patch(`/leads/${id}/link-company`, payload);
  return res?.data?.lead || null;
}

/**
 * Archives a lead (Admin and Sales Manager only).
 */
export async function archiveLead(id, client = apiClient) {
  const res = await client.delete(`/leads/${id}`);
  return res?.data?.lead || null;
}
