export const AUTH_REFRESH_LOCK_NAME = 'mp_auth_refresh';
export const AUTH_BROADCAST_CHANNEL_NAME = 'mp_auth_channel';

/**
 * Error thrown when the browser lacks Web Locks API support required for
 * safe cross-tab refresh coordination, or when refresh coordination fails.
 */
export class WebLocksUnavailableError extends Error {
  constructor() {
    super(
      'Your browser does not support the Web Locks API required for secure cross-tab session refresh. Please sign in again or use a supported browser.'
    );
    this.name = 'WebLocksUnavailableError';
    this.status = 401;
    this.code = 'WEB_LOCKS_UNAVAILABLE';
  }
}

/**
 * Coordinates token refresh across same-tab concurrent requests (via `refreshPromise`)
 * and across browser tabs (via mandatory Web Locks API + non-sensitive BroadcastChannel).
 *
 * @param {{
 *   locks?: { request: Function } | null,
 *   BroadcastChannelImpl?: typeof BroadcastChannel | null,
 *   now?: () => number
 * }} [options]
 */
export function createAuthRefreshCoordinator({
  locks = typeof navigator !== 'undefined' ? navigator.locks : undefined,
  BroadcastChannelImpl = typeof BroadcastChannel !== 'undefined' ? BroadcastChannel : null,
  now = () => Date.now(),
} = {}) {
  let refreshPromise = null;
  let lastBroadcastRefreshAt = 0;
  const listeners = new Set();

  const channel = BroadcastChannelImpl ? new BroadcastChannelImpl(AUTH_BROADCAST_CHANNEL_NAME) : null;

  if (channel) {
    channel.onmessage = (event) => {
      const payload = event?.data;
      if (!payload || typeof payload !== 'object') {
        return;
      }

      if (payload.type === 'REFRESH_SUCCESS' && typeof payload.refreshedAt === 'number') {
        lastBroadcastRefreshAt = Math.max(lastBroadcastRefreshAt, payload.refreshedAt);
        for (const listener of listeners) {
          listener({ type: 'REFRESH_SUCCESS', refreshedAt: payload.refreshedAt });
        }
        return;
      }

      if (payload.type === 'LOGOUT' && typeof payload.loggedOutAt === 'number') {
        for (const listener of listeners) {
          listener({ type: 'LOGOUT', loggedOutAt: payload.loggedOutAt });
        }
      }
    };
  }

  function isWebLocksAvailable() {
    return Boolean(locks && typeof locks.request === 'function');
  }

  /**
   * Coordinates a single refresh operation across tabs and deduplicates within this tab.
   * Throws WebLocksUnavailableError if Web Locks API is not supported.
   *
   * @param {number} failedAtMs
   * @param {() => Promise<void>} performRefresh
   * @returns {Promise<{ refreshedByOtherTab: boolean }>}
   */
  function coordinateRefresh(failedAtMs, performRefresh) {
    if (!isWebLocksAvailable()) {
      return Promise.reject(new WebLocksUnavailableError());
    }

    if (refreshPromise) {
      return refreshPromise;
    }

    refreshPromise = locks
      .request(AUTH_REFRESH_LOCK_NAME, async () => {
        if (lastBroadcastRefreshAt > failedAtMs) {
          return { refreshedByOtherTab: true };
        }

        await performRefresh();
        const refreshedAt = now();
        lastBroadcastRefreshAt = Math.max(lastBroadcastRefreshAt, refreshedAt);

        if (channel) {
          // Only non-sensitive coordination metadata is broadcast; never tokens or credentials.
          channel.postMessage({ type: 'REFRESH_SUCCESS', refreshedAt });
        }

        return { refreshedByOtherTab: false };
      })
      .finally(() => {
        refreshPromise = null;
      });

    return refreshPromise;
  }

  function broadcastLogout() {
    if (channel) {
      channel.postMessage({ type: 'LOGOUT', loggedOutAt: now() });
    }
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function destroy() {
    listeners.clear();
    if (channel && typeof channel.close === 'function') {
      channel.close();
    }
  }

  return {
    isWebLocksAvailable,
    coordinateRefresh,
    broadcastLogout,
    subscribe,
    destroy,
  };
}
