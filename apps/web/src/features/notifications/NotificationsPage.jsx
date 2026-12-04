import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES } from '../auth/roles.js';
import { useNotifications } from './NotificationContext.jsx';
import {
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from './notificationsApi.js';

const TYPE_LABELS = {
  task_due_soon: 'Task Due Soon',
  lead_assigned: 'Lead Assigned',
  lead_status_changed: 'Lead Status',
  high_intent_company: 'High Intent',
  campaign_target_reached: 'Campaign',
};

function resolveEntityTarget(notification, userRole) {
  if (!notification?.entityType || !notification?.entityId) {
    return null;
  }

  const id = String(notification.entityId);
  switch (notification.entityType) {
    case 'task':
      return { to: '/tasks', label: 'Open Tasks' };
    case 'company':
      return { to: `/companies/${id}`, label: 'View Company' };
    case 'lead':
      if (userRole === USER_ROLES.MARKETING_MANAGER) {
        return null;
      }
      return { to: `/leads/${id}`, label: 'View Lead' };
    case 'campaign':
      return { to: `/campaigns/${id}`, label: 'View Campaign' };
    default:
      return null;
  }
}

function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Persistent CRM Notification History page (`/notifications`) synced with Socket.IO.
 */
export function NotificationsPage() {
  const { user } = useAuth();
  const { setUnreadCount, syncVersion, connectionStatus } = useNotifications();

  const [notifications, setNotifications] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1, unreadCount: 0 });
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [busyId, setBusyId] = useState('');
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const result = await listNotifications({ unreadOnly, page, limit: 20 });
      setNotifications(result.notifications);
      setMeta(result.meta);
      if (typeof result.meta?.unreadCount === 'number') {
        setUnreadCount(result.meta.unreadCount);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load notifications.');
    } finally {
      setIsLoading(false);
    }
  }, [unreadOnly, page, setUnreadCount]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, syncVersion]);

  async function handleMarkRead(id) {
    setBusyId(id);
    setError('');
    setActionMessage('');
    try {
      const updated = await markNotificationAsRead(id);
      setNotifications((prev) =>
        prev
          .map((item) => (String(item._id) === String(id) ? { ...item, ...updated } : item))
          .filter((item) => (!unreadOnly ? true : !item.isRead))
      );
      const nextUnread = Math.max(0, (meta.unreadCount ?? 1) - 1);
      setMeta((prev) => ({ ...prev, unreadCount: nextUnread }));
      setUnreadCount(nextUnread);
      setActionMessage('Notification marked as read.');
    } catch (err) {
      setError(err?.message || 'Unable to mark notification as read.');
    } finally {
      setBusyId('');
    }
  }

  async function handleMarkAllRead() {
    setIsMarkingAll(true);
    setError('');
    setActionMessage('');
    try {
      const modifiedCount = await markAllNotificationsAsRead();
      setUnreadCount(0);
      setActionMessage(
        modifiedCount > 0
          ? `Marked ${modifiedCount} notification(s) as read.`
          : 'All notifications are already read.'
      );
      await loadNotifications();
    } catch (err) {
      setError(err?.message || 'Unable to mark all notifications as read.');
    } finally {
      setIsMarkingAll(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
            Notifications
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-secondary">
            Persistent alerts and real-time updates scoped to your account.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-control border border-hairline bg-surface text-[12px] font-medium text-ink-secondary"
            title="Real-time Socket.IO connection status"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connectionStatus === 'connected' ? 'bg-[#059669]' : 'bg-ink-muted'
              }`}
            />
            {connectionStatus === 'connected' ? 'Live' : 'Sync'}
          </span>
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={isMarkingAll || meta.unreadCount === 0}
            className="h-9 px-3.5 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
          >
            {isMarkingAll ? 'Marking...' : 'Mark all as read'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-hairline rounded-card px-4 py-3">
        <div className="flex items-center gap-2" role="tablist" aria-label="Notification filter">
          <button
            type="button"
            role="tab"
            aria-selected={!unreadOnly}
            onClick={() => {
              setUnreadOnly(false);
              setPage(1);
            }}
            className={`h-8 px-3 rounded-control text-[13px] font-medium transition-colors ${
              !unreadOnly
                ? 'bg-brand-tint text-brand-primary'
                : 'text-ink-secondary hover:bg-subtle'
            }`}
          >
            All ({meta.total})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={unreadOnly}
            onClick={() => {
              setUnreadOnly(true);
              setPage(1);
            }}
            className={`h-8 px-3 rounded-control text-[13px] font-medium transition-colors ${
              unreadOnly
                ? 'bg-brand-tint text-brand-primary'
                : 'text-ink-secondary hover:bg-subtle'
            }`}
          >
            Unread ({meta.unreadCount ?? 0})
          </button>
        </div>

        <button
          type="button"
          onClick={loadNotifications}
          className="h-8 px-3 rounded-control border border-hairline text-[12.5px] font-medium text-ink-secondary hover:bg-subtle"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[13px] text-[#991b1b] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadNotifications}
            className="px-2.5 py-1 rounded-control border border-[#fca5a5] bg-white text-[12px] font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {actionMessage && (
        <div
          role="status"
          className="rounded-card border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-2.5 text-[13px] text-[#065f46]"
        >
          {actionMessage}
        </div>
      )}

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading notifications"
          className="bg-surface border border-hairline rounded-card p-4 space-y-3 animate-pulse"
        >
          <div className="h-14 bg-subtle rounded" />
          <div className="h-14 bg-subtle rounded" />
          <div className="h-14 bg-subtle rounded" />
        </div>
      ) : notifications.length === 0 ? (
        <div className="bg-surface border border-hairline rounded-card p-8 text-center">
          <p className="text-[14px] font-medium text-ink-primary">
            {unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          </p>
          <p className="mt-1 text-[13px] text-ink-secondary">
            {unreadOnly
              ? 'You are all caught up.'
              : 'Due-soon task reminders and lead updates will appear here.'}
          </p>
        </div>
      ) : (
        <ul className="bg-surface border border-hairline rounded-card divide-y divide-hairline">
          {notifications.map((item) => {
            const id = String(item._id);
            const target = resolveEntityTarget(item, user?.role);
            return (
              <li
                key={id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  item.isRead ? 'bg-surface' : 'bg-brand-tint/30'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.isRead && (
                      <span
                        className="inline-block h-2 w-2 rounded-full bg-brand-primary"
                        aria-label="Unread"
                      />
                    )}
                    <span className="px-2 py-0.5 rounded-control border border-hairline bg-subtle text-[11px] font-medium text-ink-secondary">
                      {TYPE_LABELS[item.type] || item.type}
                    </span>
                    <span className="text-[12px] text-ink-muted tabular-nums">
                      {formatTimestamp(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-[14px] font-semibold text-ink-primary">{item.title}</p>
                  <p className="text-[13px] text-ink-secondary">{item.message}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {target && (
                    <Link
                      to={target.to}
                      className="h-8 px-3 inline-flex items-center rounded-control border border-strong bg-surface text-[12.5px] font-medium text-brand-primary hover:bg-subtle"
                    >
                      {target.label}
                    </Link>
                  )}
                  {!item.isRead ? (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(id)}
                      disabled={busyId === id}
                      className="h-8 px-3 rounded-control bg-brand-primary text-white text-[12.5px] font-medium hover:opacity-95 disabled:opacity-60"
                    >
                      {busyId === id ? 'Saving...' : 'Mark as read'}
                    </button>
                  ) : (
                    <span className="text-[12px] text-ink-muted px-2">Read</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-[13px] text-ink-secondary">
          <span className="tabular-nums">
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-3 rounded-control border border-strong bg-surface disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="h-8 px-3 rounded-control border border-strong bg-surface disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
