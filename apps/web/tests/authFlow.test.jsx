import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/App.jsx';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import { createApiClient } from '../src/services/apiClient.js';
import { createAuthRefreshCoordinator } from '../src/services/authRefreshCoordinator.js';

function createMockWebLocks() {
  return {
    request: vi.fn((_name, cb) => cb()),
  };
}

function createMockBroadcastChannelFactory() {
  const channels = [];
  class MockBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      this.postedMessages = [];
      channels.push(this);
    }
    postMessage(data) {
      this.postedMessages.push(data);
      for (const peer of channels) {
        if (peer !== this && peer.name === this.name && typeof peer.onmessage === 'function') {
          peer.onmessage({ data });
        }
      }
    }
    close() {
      const idx = channels.indexOf(this);
      if (idx !== -1) channels.splice(idx, 1);
    }
  }
  return { MockBroadcastChannel, channels };
}

describe('CRM authentication & session management flow (RTL)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('prevents flash of protected content during session restoration and redirects unauthenticated users to /login', async () => {
    let resolveMe;
    const mockFetch = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveMe = resolve;
        })
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: createAuthRefreshCoordinator({
        locks: createMockWebLocks(),
        BroadcastChannelImpl: null,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    // Loading state shown; protected dashboard content must NOT flash
    expect(screen.getByRole('status')).toHaveTextContent('Restoring session...');
    expect(screen.queryByRole('heading', { name: 'Workspace Foundation' })).not.toBeInTheDocument();

    await act(async () => {
      resolveMe(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        )
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to MarketPulse' })).toBeInTheDocument();
    });
  });

  it('restores session via /auth/me (including transparent refresh on TOKEN_EXPIRED)', async () => {
    let refreshed = false;
    const mockFetch = vi.fn(async (url) => {
      if (url.endsWith('/auth/refresh')) {
        refreshed = true;
        return new Response(JSON.stringify({ success: true, data: { user: { id: 'u1' } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (url.endsWith('/auth/me') && !refreshed) {
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'TOKEN_EXPIRED', message: 'Access token has expired.' },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          data: {
            user: {
              id: 'u1',
              name: 'Priya Admin',
              email: 'priya@marketpulse.local',
              role: 'admin',
              isActive: true,
            },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: createAuthRefreshCoordinator({
        locks: createMockWebLocks(),
        BroadcastChannelImpl: null,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Workspace Foundation' })).toBeInTheDocument();
    });

    // Admin sees User Management link in role-aware navigation
    expect(screen.getByRole('link', { name: /User Management/i })).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('validates login form, handles failed login, logs in successfully, and hides admin nav for non-admins', async () => {
    let loginAttempt = 0;
    const mockFetch = vi.fn(async (url, options) => {
      if (url.endsWith('/auth/me')) {
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.endsWith('/auth/login')) {
        loginAttempt += 1;
        expect(options.credentials).toBe('include');
        expect(options.headers['X-CSRF-Token']).toBe('csrf.token');

        if (loginAttempt === 1) {
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
            }),
            { status: 401, headers: { 'content-type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({
            success: true,
            data: {
              user: {
                id: 'u2',
                name: 'Rohan Rep',
                email: 'rohan@marketpulse.local',
                role: 'sales_rep',
                isActive: true,
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: createAuthRefreshCoordinator({
        locks: createMockWebLocks(),
        BroadcastChannelImpl: null,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to MarketPulse' })).toBeInTheDocument();
    });

    // Client-side validation on empty submit
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();

    // Failed login (401 INVALID_CREDENTIALS)
    fireEvent.change(screen.getByLabelText('Work Email'), {
      target: { value: 'rohan@marketpulse.local' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'WrongPassword#2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password.');
    });

    // Successful login redirects back to /dashboard
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'CorrectPassword#2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Workspace Foundation' })).toBeInTheDocument();
    });

    // Sales Rep must NOT see Admin-only User Management link
    expect(screen.queryByRole('link', { name: /User Management/i })).not.toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('logs out cleanly, broadcasts non-sensitive LOGOUT event across tabs, and redirects to /login', async () => {
    const { MockBroadcastChannel, channels } = createMockBroadcastChannelFactory();
    const mockFetch = vi.fn(async (url) => {
      if (url.endsWith('/auth/logout')) {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const tab1Coordinator = createAuthRefreshCoordinator({
      locks: createMockWebLocks(),
      BroadcastChannelImpl: MockBroadcastChannel,
      now: () => 5000,
    });
    const tab2Coordinator = createAuthRefreshCoordinator({
      locks: createMockWebLocks(),
      BroadcastChannelImpl: MockBroadcastChannel,
      now: () => 5000,
    });

    const client1 = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: tab1Coordinator,
    });
    const client2 = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: tab2Coordinator,
    });

    const user = {
      id: 'u1',
      name: 'Rohan Rep',
      email: 'rohan@marketpulse.local',
      role: 'sales_rep',
      isActive: true,
    };

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider client={client1} initialUser={user}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider client={client2} initialUser={user}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    const signOutButtons = screen.getAllByRole('button', { name: 'Sign out' });
    expect(signOutButtons).toHaveLength(2);

    fireEvent.click(signOutButtons[0]);

    await waitFor(() => {
      expect(screen.getAllByRole('heading', { name: 'Sign in to MarketPulse' })).toHaveLength(2);
    });

    expect(channels[0].postedMessages).toEqual([{ type: 'LOGOUT', loggedOutAt: 5000 }]);
  });

  it('displays actionable error on /login when Web Locks API is unavailable during session refresh', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'TOKEN_EXPIRED', message: 'Access token has expired.' },
        }),
        { status: 401, headers: { 'content-type': 'application/json' } }
      );
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: createAuthRefreshCoordinator({
        locks: undefined,
        BroadcastChannelImpl: null,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to MarketPulse' })).toBeInTheDocument();
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/Web Locks API/i);
  });
});
