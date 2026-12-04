import { apiClient } from '../../services/apiClient.js';

function buildQuery(params = {}) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  return searchParams.toString();
}

export async function getAnalyticsOverview(params = {}, client = apiClient) {
  const query = buildQuery(params);
  const path = query ? `/analytics/overview?${query}` : '/analytics/overview';
  const res = await client.get(path);
  return res?.data || null;
}

export async function getAnalyticsLeads(params = {}, client = apiClient) {
  const query = buildQuery(params);
  const path = query ? `/analytics/leads?${query}` : '/analytics/leads';
  const res = await client.get(path);
  return res?.data || null;
}

export async function getAnalyticsIntent(params = {}, client = apiClient) {
  const query = buildQuery(params);
  const path = query ? `/analytics/intent?${query}` : '/analytics/intent';
  const res = await client.get(path);
  return res?.data || null;
}

export async function getAnalyticsCampaigns(params = {}, client = apiClient) {
  const query = buildQuery(params);
  const path = query ? `/analytics/campaigns?${query}` : '/analytics/campaigns';
  const res = await client.get(path);
  return res?.data || null;
}

export async function getAnalyticsActivities(params = {}, client = apiClient) {
  const query = buildQuery(params);
  const path = query ? `/analytics/activities?${query}` : '/analytics/activities';
  const res = await client.get(path);
  return {
    ...(res?.data || { items: [] }),
    meta: res?.meta || { page: 1, limit: 10, total: 0, totalPages: 1 },
  };
}
