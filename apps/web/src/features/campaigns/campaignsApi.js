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

export async function listCampaigns(params = {}, client = apiClient) {
  const query = buildQuery(params);
  const path = query ? `/campaigns?${query}` : '/campaigns';
  const res = await client.get(path);
  return {
    campaigns: res?.data?.campaigns || [],
    meta: res?.meta || { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

export async function getCampaign(id, client = apiClient) {
  const res = await client.get(`/campaigns/${id}`);
  return {
    campaign: res?.data?.campaign || null,
    metrics: res?.data?.metrics || null,
  };
}

export async function getCampaignMetrics(id, client = apiClient) {
  const res = await client.get(`/campaigns/${id}/metrics`);
  return res?.data?.metrics || null;
}

export async function createCampaign(payload, client = apiClient) {
  const res = await client.post('/campaigns', payload);
  return res?.data?.campaign || null;
}

export async function updateCampaign(id, payload, client = apiClient) {
  const res = await client.patch(`/campaigns/${id}`, payload);
  return res?.data?.campaign || null;
}

export async function transitionCampaignStatus(id, status, client = apiClient) {
  const res = await client.patch(`/campaigns/${id}/status`, { status });
  return res?.data?.campaign || null;
}

export async function listCampaignAccounts(id, params = {}, client = apiClient) {
  const query = buildQuery(params);
  const path = query ? `/campaigns/${id}/accounts?${query}` : `/campaigns/${id}/accounts`;
  const res = await client.get(path);
  return {
    accounts: res?.data?.accounts || [],
    meta: res?.meta || { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

export async function enrollCampaignAccounts(id, payload, client = apiClient) {
  const res = await client.post(`/campaigns/${id}/accounts`, payload);
  return res?.data?.enrollment || null;
}

export async function updateCampaignAccountStatus(
  id,
  companyId,
  enrollmentStatus,
  client = apiClient
) {
  const res = await client.patch(`/campaigns/${id}/accounts/${companyId}`, {
    enrollmentStatus,
  });
  return res?.data?.account || null;
}

export async function removeCampaignAccount(id, companyId, client = apiClient) {
  const res = await client.delete(`/campaigns/${id}/accounts/${companyId}`);
  return res?.data || null;
}

export async function listAttributionCandidates(id, params = {}, client = apiClient) {
  const query = buildQuery(params);
  const path = query
    ? `/campaigns/${id}/attribution-candidates?${query}`
    : `/campaigns/${id}/attribution-candidates`;
  const res = await client.get(path);
  return {
    candidates: res?.data?.candidates || [],
    meta: res?.meta || { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

export async function attributeLeadCampaign(leadId, campaignId, client = apiClient) {
  const res = await client.patch(`/leads/${leadId}/campaign`, {
    campaign: campaignId ?? null,
  });
  return res?.data?.lead || null;
}
