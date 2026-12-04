import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ApiClientError, apiClient } from '../../services/apiClient.js';
import {
  fetchCurrentUser,
  loginWithCredentials,
  logoutCurrentSession,
} from './authApi.js';

const AuthContext = createContext(null);

const ACTIONABLE_SESSION_ERROR_CODES = new Set([
  'WEB_LOCKS_UNAVAILABLE',
  'TOKEN_REUSE_DETECTED',
  'TOKEN_INVALIDATED',
]);

/**
 * Centralized authentication state provider backed by HttpOnly cookies and `/api/v1/auth/me`.
 * Never stores tokens in localStorage, sessionStorage, or IndexedDB.
 */
export function AuthProvider({ children, client = apiClient, initialUser = undefined }) {
  const [user, setUser] = useState(initialUser !== undefined ? initialUser : null);
  const [isLoading, setIsLoading] = useState(initialUser === undefined);
  const [sessionError, setSessionError] = useState(null);

  useEffect(() => {
    client.setOnSessionExpired((err) => {
      setUser(null);
      setSessionError(
        err?.message || 'Your session has expired. Please sign in again.'
      );
    });

    const unsubscribe = client.refreshCoordinator?.subscribe((event) => {
      if (event?.type === 'LOGOUT') {
        setUser(null);
        setSessionError(null);
      }
    });

    return () => {
      client.setOnSessionExpired(null);
      unsubscribe?.();
    };
  }, [client]);

  useEffect(() => {
    if (initialUser !== undefined) {
      return undefined;
    }

    let cancelled = false;

    async function restoreSession() {
      setIsLoading(true);
      try {
        const currentUser = await fetchCurrentUser(client);
        if (!cancelled) {
          setUser(currentUser);
          setSessionError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setUser(null);
          if (
            err instanceof ApiClientError &&
            ACTIONABLE_SESSION_ERROR_CODES.has(err.code)
          ) {
            setSessionError(err.message);
          } else {
            setSessionError(null);
          }
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, [client, initialUser]);

  const clearSessionError = useCallback(() => {
    setSessionError(null);
  }, []);

  const login = useCallback(
    async ({ email, password }) => {
      const authenticatedUser = await loginWithCredentials({ email, password }, client);
      setUser(authenticatedUser);
      setSessionError(null);
      return authenticatedUser;
    },
    [client]
  );

  const logout = useCallback(async () => {
    try {
      await logoutCurrentSession(client);
    } finally {
      setUser(null);
      setSessionError(null);
      client.refreshCoordinator?.broadcastLogout();
    }
  }, [client]);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      sessionError,
      clearSessionError,
      login,
      logout,
    }),
    [user, isLoading, sessionError, clearSessionError, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Hook to access MarketPulse authentication state and actions.
 */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
