import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from './notifications.service.js';

export const notificationsController = {
  list: asyncHandler(async (req, res) => {
    const result = await listNotifications(req.user, req.validatedQuery);
    return sendSuccess(res, 200, result.data, result.meta);
  }),

  unreadCount: asyncHandler(async (req, res) => {
    const result = await getUnreadNotificationCount(req.user);
    return sendSuccess(res, 200, result);
  }),

  markRead: asyncHandler(async (req, res) => {
    const notification = await markNotificationAsRead(req.user, req.params.id);
    return sendSuccess(res, 200, { notification });
  }),

  markAllRead: asyncHandler(async (req, res) => {
    const result = await markAllNotificationsAsRead(req.user);
    return sendSuccess(res, 200, result);
  }),
};
