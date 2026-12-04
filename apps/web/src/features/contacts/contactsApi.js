import { apiClient } from '../../services/apiClient.js';

/**
 * Fetches paginated, filtered, and sorted contacts.
 */
export async function listContacts(params = {}, client = apiClient) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  const path = query ? `/contacts?${query}` : '/contacts';
  const res = await client.get(path);
  return {
    contacts: res?.data?.contacts || [],
    meta: res?.meta || { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

/**
 * Creates a new contact.
 */
export async function createContact(payload, client = apiClient) {
  const res = await client.post('/contacts', payload);
  return res?.data?.contact || null;
}

/**
 * Updates permitted fields on an existing contact.
 */
export async function updateContact(id, payload, client = apiClient) {
  const res = await client.patch(`/contacts/${id}`, payload);
  return res?.data?.contact || null;
}

/**
 * Atomically sets a contact as the sole primary contact for its company.
 */
export async function setPrimaryContact(id, client = apiClient) {
  const res = await client.patch(`/contacts/${id}/primary`, {});
  return res?.data?.contact || null;
}

/**
 * Soft-archives a contact.
 */
export async function archiveContact(id, client = apiClient) {
  const res = await client.delete(`/contacts/${id}`);
  return res?.data?.contact || null;
}
