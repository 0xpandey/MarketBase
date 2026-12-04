import { apiClient } from '../../services/apiClient.js';

function buildQueryString(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export async function listTasks(params = {}, client = apiClient) {
  const qs = buildQueryString(params);
  const res = await client.get(`/tasks${qs}`);
  return {
    tasks: res.data?.tasks || [],
    meta: res.meta || { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

export async function createTask(payload, client = apiClient) {
  const res = await client.post('/tasks', payload);
  return res.data?.task;
}

export async function updateTask(id, payload, client = apiClient) {
  const res = await client.patch(`/tasks/${id}`, payload);
  return res.data?.task;
}

export async function completeTask(id, client = apiClient) {
  const res = await client.patch(`/tasks/${id}/complete`, {});
  return res.data?.task;
}

export async function deleteTask(id, client = apiClient) {
  await client.delete(`/tasks/${id}`);
  return true;
}
