import mongoose from 'mongoose';
import {
  assertNotificationAccess,
  buildNotificationScopeFilter,
} from '../auth/authorization.policy.js';
import {
  emitNotificationToUser,
  emitUnreadCountToUser,
} from '../../socket/socketServer.js';
import { Notification } from './notification.model.js';

function isDuplicateKeyError(err) {
  return err?.code === 11000 || err?.cause?.code === 11000;
}

/**
 * Formats a persisted Notification document for the `notification:new` Socket.IO event contract.
 *
 * @param {import('mongoose').Document | Record<string, unknown>} doc
 */
export function formatNotificationSocketPayload(doc) {
  return {
    id: String(doc._id),
    type: doc.type,
    title: doc.title,
    message: doc.message,
    entityType: doc.entityType ?? null,
    entityId: doc.entityId ? String(doc.entityId) : null,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : doc.createdAt || new Date().toISOString(),
  };
}

/**
 * Persists a Notification document in MongoDB first, then emits `notification:new`
 * and `notification:unread_count` to `user:${recipientId}` only after persistence succeeds.
 * Safely ignores duplicate-key (`11000`) collisions when `deduplicationKey` is supplied.
 *
 * @param {{
 *   recipient: string | import('mongoose').Types.ObjectId,
 *   type: string,
 *   title: string,
 *   message: string,
 *   entityType?: string,
 *   entityId?: string | import('mongoose').Types.ObjectId,
 *   deduplicationKey?: string
 * }} input
 * @param {{
 *   emitNew?: typeof emitNotificationToUser,
 *   emitUnreadCount?: typeof emitUnreadCountToUser
 * }} [delivery]
 */
export async function createAndDeliverNotification(
  { recipient, type, title, message, entityType, entityId, deduplicationKey },
  delivery = {}
) {
  const emitNew = delivery.emitNew || emitNotificationToUser;
  const emitCount = delivery.emitUnreadCount || emitUnreadCountToUser;

  const docPayload = {
    recipient,
    type,
    title,
    message,
  };

  if (entityType !== undefined && entityType !== null) {
    docPayload.entityType = entityType;
  }
  if (entityId !== undefined && entityId !== null) {
    docPayload.entityId = entityId;
  }
  if (typeof deduplicationKey === 'string' && deduplicationKey.trim()) {
    docPayload.deduplicationKey = deduplicationKey.trim();
  }

  let saved;
  try {
    saved = await Notification.create(docPayload);
  } catch (err) {
    if (docPayload.deduplicationKey && isDuplicateKeyError(err)) {
      return {
        created: false,
        deduplicated: true,
        notification: null,
      };
    }
    throw err;
  }

  const recipientId = String(saved.recipient);

  // Post-persistence Socket.IO delivery: failures are caught/logged and never roll back the DB write.
  try {
    emitNew(recipientId, formatNotificationSocketPayload(saved));
    const unreadCount = await Notification.countDocuments({
      recipient: saved.recipient,
      isRead: false,
    });
    emitCount(recipientId, unreadCount);
  } catch {
    // Best-effort real-time delivery; persistent API remains source of truth.
  }

  return {
    created: true,
    deduplicated: false,
    notification: saved,
  };
}

/**
 * Persists one Notification per authorized recipient and emits separately to each `user:${recipientId}` room.
 *
 * @param {Array<Parameters<typeof createAndDeliverNotification>[0]>} items
 */
export async function createAndDeliverBulkNotifications(items, delivery = {}) {
  const results = [];
  for (const item of items) {
    // Sequential per-recipient persistence guarantees independent failure/deduplication isolation.
    // eslint-disable-next-line no-await-in-loop
    const res = await createAndDeliverNotification(item, delivery);
    results.push(res);
  }
  return results;
}

/**
 * Lists notifications strictly scoped to the authenticated recipient (`req.user.id`).
 */
export async function listNotifications(actor, query) {
  const scopeFilter = buildNotificationScopeFilter(actor);
  const filter = { ...scopeFilter };

  if (query.unreadOnly) {
    filter.isRead = false;
  }

  const skip = (query.page - 1) * query.limit;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...scopeFilter, isRead: false }),
  ]);

  return {
    data: { notifications },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      unreadCount,
    },
  };
}

/**
 * Returns the unread notification count for the authenticated recipient.
 */
export async function getUnreadNotificationCount(actor) {
  const scopeFilter = buildNotificationScopeFilter(actor);
  const count = await Notification.countDocuments({
    ...scopeFilter,
    isRead: false,
  });

  return { count };
}

/**
 * Marks a single notification as read (strictly recipient-only).
 */
export async function markNotificationAsRead(actor, notificationId, delivery = {}) {
  const notification = await Notification.findById(notificationId);
  assertNotificationAccess(actor, notification, { notFoundOnDeny: true });

  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();

    const emitCount = delivery.emitUnreadCount || emitUnreadCountToUser;
    try {
      const unreadCount = await Notification.countDocuments({
        recipient: new mongoose.Types.ObjectId(actor.id),
        isRead: false,
      });
      emitCount(actor.id, unreadCount);
    } catch {
      // Best-effort Socket.IO unread count sync.
    }
  }

  return notification.toJSON();
}

/**
 * Marks all unread notifications for the authenticated recipient as read.
 */
export async function markAllNotificationsAsRead(actor, delivery = {}) {
  const scopeFilter = buildNotificationScopeFilter(actor);
  const result = await Notification.updateMany(
    { ...scopeFilter, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );

  const emitCount = delivery.emitUnreadCount || emitUnreadCountToUser;
  try {
    emitCount(actor.id, 0);
  } catch {
    // Best-effort Socket.IO unread count sync.
  }

  return {
    modifiedCount: result.modifiedCount ?? 0,
  };
}
