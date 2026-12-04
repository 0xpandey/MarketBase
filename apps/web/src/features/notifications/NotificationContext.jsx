import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { loadWebEnv } from '../../config/env.js';
import { apiClient } from '../../services/apiClient.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { getUnreadNotificationCount } from './notificationsApi.js';

const NotificationContext = createContext(null);

export const SOCKET_IO_PATH = '/api/v1/socket.io';

function resolveSocketOrigin() {
  try {
    const env = loadWebEnv();
    if (env.socketUrl) {
      return env.socketUrl;
    }
    return new URL(env.apiBaseUrl).origin;
  } catch {
    return 'http://localhost:5000';
  }
}

/**
 * Manages authenticated cookie-based Socket.IO notification subscription,
 * unread count state, and reconnect recovery from the persistent REST API.
 */
export function NotificationProvider({
  children,
  client = apiClient,
  socketFactory = null,
}) {
  const { user, isAuthenticated } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [syncVersion, setSyncVersion] = useState(0);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const socketRef = useRef(null);

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      return 0;
    }
    try {
      const count = await getUnreadNotificationCount(client);
      setUnreadCount(count);
      return count;
    } catch {
      return 0;
    }
  }, [client, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      if (socketRef.current) {
        socketRef.current.removeAllListeners?.();
        socketRef.current.disconnect?.();
        socketRef.current = null;
      }
      setUnreadCount(0);
      setRecentNotifications([]);
      setConnectionStatus('disconnected');
      setLiveAnnouncement('');
      return undefined;
    }

    let cancelled = false;
    let activeSocket = null;
    refreshUnreadCount();

    const handleConnect = () => {
      if (cancelled) return;
      setConnectionStatus('connected');
      refreshUnreadCount();
      setSyncVersion((v) => v + 1);
    };

    const handleDisconnect = () => {
      if (cancelled) return;
      setConnectionStatus('disconnected');
    };

    const handleConnectError = () => {
      if (cancelled) return;
      setConnectionStatus('disconnected');
    };

    const handleNewNotification = (payload) => {
      if (cancelled || !payload || !payload.id) return;
      setRecentNotifications((prev) => {
        if (prev.some((item) => item.id === payload.id)) {
          return prev;
        }
        return [payload, ...prev].slice(0, 20);
      });
      setUnreadCount((prev) => prev + 1);
      setLiveAnnouncement(payload.title || 'New notification received');
      setSyncVersion((v) => v + 1);
    };

    const handleUnreadCount = (payload) => {
      if (cancelled) return;
      if (typeof payload?.count === 'number') {
        setUnreadCount(Math.max(0, payload.count));
      }
    };

    async function connectSocket() {
      setConnectionStatus('connecting');
      let resolveSocket = socketFactory;
      if (!resolveSocket) {
        const mod = await import('socket.io-client');
        resolveSocket = mod.io;
      }
      if (cancelled) {
        return;
      }

      const socketOrigin = resolveSocketOrigin();
      const socket = resolveSocket(socketOrigin, {
        path: SOCKET_IO_PATH,
        withCredentials: true,
        autoConnect: true,
      });
      activeSocket = socket;
      socketRef.current = socket;

      socket.on('connect', handleConnect);
      socket.on('disconnect', handleDisconnect);
      socket.on('connect_error', handleConnectError);
      socket.on('notification:new', handleNewNotification);
      socket.on('notification:unread_count', handleUnreadCount);
    }

    connectSocket().catch(() => {
      if (!cancelled) {
        setConnectionStatus('disconnected');
      }
    });

    return () => {
      cancelled = true;
      if (activeSocket) {
        activeSocket.off('connect', handleConnect);
        activeSocket.off('disconnect', handleDisconnect);
        activeSocket.off('connect_error', handleConnectError);
        activeSocket.off('notification:new', handleNewNotification);
        activeSocket.off('notification:unread_count', handleUnreadCount);
        activeSocket.disconnect();
        if (socketRef.current === activeSocket) {
          socketRef.current = null;
        }
      }
    };
  }, [isAuthenticated, user?.id, socketFactory, refreshUnreadCount]);

  const value = useMemo(
    () => ({
      unreadCount,
      setUnreadCount,
      recentNotifications,
      connectionStatus,
      syncVersion,
      liveAnnouncement,
      refreshUnreadCount,
    }),
    [
      unreadCount,
      recentNotifications,
      connectionStatus,
      syncVersion,
      liveAnnouncement,
      refreshUnreadCount,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    return {
      unreadCount: 0,
      setUnreadCount: () => {},
      recentNotifications: [],
      connectionStatus: 'disconnected',
      syncVersion: 0,
      liveAnnouncement: '',
      refreshUnreadCount: async () => 0,
    };
  }
  return ctx;
}
