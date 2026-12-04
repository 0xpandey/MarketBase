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

export async function listNotifications(params = {}, client = apiClient) {
  const qs = buildQueryString(params);
  const res = await client.get(`/notifications${qs}`);
  return {
    notifications: res.data?.notifications || [],
    meta: res.meta || { page: 1, limit: 20, total: 0, totalPages: 1, unreadCount: 0 },
  };
}

export async function getUnreadNotificationCount(client = apiClient) {
  const res = await client.get('/notifications/unread-count');
  return res.data?.count ?? 0;
}

export async function markNotificationAsRead(id, client = apiClient) {
  const res = await client.patch(`/notifications/${id}/read`, {});
  return res.data?.notification;
}

export async function markAllNotificationsAsRead(client = apiClient) {
  const res = await client.patch('/notifications/read-all', {});
  return res.data?.modifiedCount ?? 0;
}
