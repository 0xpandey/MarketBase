import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient } from '../src/services/apiClient.js';
import {
  AUTH_BROADCAST_CHANNEL_NAME,
  AUTH_REFRESH_LOCK_NAME,
  createAuthRefreshCoordinator,
} from '../src/services/authRefreshCoordinator.js';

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
      if (idx !== -1) {
        channels.splice(idx, 1);
      }
    }
  }

  return { MockBroadcastChannel, channels };
}

function createMockWebLocks() {
  let queue = Promise.resolve();
  const requestSpy = vi.fn((_name, callback) => {
    const run = queue.then(() => callback());
    queue = run.catch(() => {});
    return run;
  });
  return { request: requestSpy };
}

describe('apiClient CSRF, Web Locks & post-lock session verification', () => {
  it('fetches CSRF token when cookie is missing and sends X-CSRF-Token + credentials on POST', async () => {
    let cookieJar = '';
    const mockFetch = vi.fn(async (url, options) => {
      if (url.endsWith('/auth/csrf-token')) {
        cookieJar = 'mp_csrf=nonce123.sig456';
        return new Response(
          JSON.stringify({ success: true, data: { csrfToken: 'nonce123.sig456' } }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      expect(options.credentials).toBe('include');
      expect(options.headers['X-CSRF-Token']).toBe('nonce123.sig456');
      return new Response(JSON.stringify({ success: true, data: { ok: true } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
      getCookieString: () => cookieJar,
      refreshCoordinator: createAuthRefreshCoordinator({
        locks: createMockWebLocks(),
        BroadcastChannelImpl: null,
      }),
    });

    const res = await client.post('/companies', { name: 'Aura Gems' });
    expect(res.data.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('verifies /auth/me after acquiring lock, performs one refresh when expired, and deduplicates same-tab requests', async () => {
    const locks = createMockWebLocks();
    const { MockBroadcastChannel, channels } = createMockBroadcastChannelFactory();
    const coordinator = createAuthRefreshCoordinator({
      locks,
      BroadcastChannelImpl: MockBroadcastChannel,
      now: () => 2000,
    });

    let accessValid = false;
    let refreshCalls = 0;
    let meVerificationCalls = 0;

    const mockFetch = vi.fn(async (url, options) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        expect(options.headers['X-CSRF-Token']).toBe('csrf.token');
        accessValid = true;
        return new Response(JSON.stringify({ success: true, data: { user: { id: 'u1' } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (!accessValid) {
        if (url.endsWith('/auth/me')) {
          meVerificationCalls += 1;
        }
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'TOKEN_EXPIRED', message: 'Access token has expired.' },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ success: true, data: { url } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: coordinator,
    });

    const [res1, res2] = await Promise.all([client.get('/companies'), client.get('/leads')]);

    expect(res1.data.url).toContain('/companies');
    expect(res2.data.url).toContain('/leads');
    expect(meVerificationCalls).toBe(1);
    expect(refreshCalls).toBe(1);
    expect(locks.request).toHaveBeenCalledWith(AUTH_REFRESH_LOCK_NAME, expect.any(Function));

    // BroadcastChannel payload contains ONLY non-sensitive coordination metadata
    expect(channels[0].name).toBe(AUTH_BROADCAST_CHANNEL_NAME);
    expect(channels[0].postedMessages).toEqual([{ type: 'REFRESH_SUCCESS', refreshedAt: 2000 }]);
    const serialized = JSON.stringify(channels[0].postedMessages);
    expect(serialized).not.toContain('token');
    expect(serialized).not.toContain('csrf');
  });

  it('second tab verifies session via /auth/me after lock acquisition and skips refresh when session is already valid', async () => {
    const locks = createMockWebLocks();
    const { MockBroadcastChannel } = createMockBroadcastChannelFactory();

    let serverAccessValid = false;
    let tabBInitialFailed = false;
    let refreshCount = 0;

    const createTabFetch = (tabId) =>
      vi.fn(async (url) => {
        if (url.endsWith('/auth/refresh')) {
          refreshCount += 1;
          serverAccessValid = true;
          return new Response(JSON.stringify({ success: true, data: { user: { id: 'u1' } } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }

        if (tabId === 'B' && url.endsWith('/companies') && !tabBInitialFailed) {
          tabBInitialFailed = true;
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'TOKEN_EXPIRED', message: 'Access token has expired.' },
            }),
            { status: 401, headers: { 'content-type': 'application/json' } }
          );
        }

        if (!serverAccessValid) {
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'TOKEN_EXPIRED', message: 'Access token has expired.' },
            }),
            { status: 401, headers: { 'content-type': 'application/json' } }
          );
        }

        return new Response(JSON.stringify({ success: true, data: { ok: true, url } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      });

    const tabAClient = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: createTabFetch('A'),
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: createAuthRefreshCoordinator({
        locks,
        BroadcastChannelImpl: MockBroadcastChannel,
      }),
    });

    const tabBFetch = createTabFetch('B');
    const tabBClient = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: tabBFetch,
      getCookieString: () => 'mp_csrf=csrf.token',
      refreshCoordinator: createAuthRefreshCoordinator({
        locks,
        BroadcastChannelImpl: MockBroadcastChannel,
      }),
    });

    // Tab A refreshes first; Tab B also saw 401 TOKEN_EXPIRED and queues behind the lock.
    const [resA, resB] = await Promise.all([
      tabAClient.get('/leads'),
      tabBClient.get('/companies'),
    ]);

    expect(resA.data.ok).toBe(true);
    expect(resB.data.ok).toBe(true);
    expect(refreshCount).toBe(1);

    // Tab B must have called /auth/me to verify the session and skipped /auth/refresh
    const tabBUrls = tabBFetch.mock.calls.map(([url]) => url);
    expect(tabBUrls).toContain('http://localhost:5000/api/v1/auth/me');
    expect(tabBUrls).not.toContain('http://localhost:5000/api/v1/auth/refresh');
  });

  it('does not loop or call /auth/refresh when /auth/me verification fails with non-expiry auth error', async () => {
    const onSessionExpired = vi.fn();
    const locks = createMockWebLocks();

    const mockFetch = vi.fn(async (url) => {
      if (url.endsWith('/auth/me')) {
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'TOKEN_INVALIDATED', message: 'Session is no longer valid.' },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      }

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
        locks,
        BroadcastChannelImpl: null,
      }),
    });
    client.setOnSessionExpired(onSessionExpired);

    await expect(client.get('/companies')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 401,
      code: 'TOKEN_INVALIDATED',
    });

    // Exactly 1 /companies + 1 /auth/me; ZERO /auth/refresh calls and no recursion
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('fails safely without fallback when Web Locks API is unavailable', async () => {
    const onSessionExpired = vi.fn();
    const coordinator = createAuthRefreshCoordinator({
      locks: undefined,
      BroadcastChannelImpl: null,
    });

    expect(coordinator.isWebLocksAvailable()).toBe(false);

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
      refreshCoordinator: coordinator,
    });
    client.setOnSessionExpired(onSessionExpired);

    await expect(client.get('/companies')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 401,
      code: 'WEB_LOCKS_UNAVAILABLE',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('clears session via onSessionExpired when refresh fails (e.g. TOKEN_REUSE_DETECTED) without retrying', async () => {
    const onSessionExpired = vi.fn();
    const coordinator = createAuthRefreshCoordinator({
      locks: createMockWebLocks(),
      BroadcastChannelImpl: null,
    });

    const mockFetch = vi.fn(async (url) => {
      if (url.endsWith('/auth/refresh')) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'TOKEN_REUSE_DETECTED',
              message: 'Refresh token reuse detected. Session family revoked.',
            },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      }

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
      refreshCoordinator: coordinator,
    });
    client.setOnSessionExpired(onSessionExpired);

    try {
      await client.get('/companies');
      expect.unreachable('Expected refresh failure to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      expect(err.code).toBe('TOKEN_REUSE_DETECTED');
    }

    // 1 /companies + 1 /auth/me + 1 /auth/refresh (no retry loop)
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('does NOT trigger onSessionExpired on network errors, timeouts, or HTTP 5xx during /auth/me or /auth/refresh', async () => {
    const scenarios = [
      {
        name: 'network error during /auth/me',
        meResponse: () => Promise.reject(new TypeError('Failed to fetch')),
        expectedCode: 'NETWORK_ERROR',
      },
      {
        name: 'timeout AbortError during /auth/me',
        meResponse: () => Promise.reject(new DOMException('The operation was aborted', 'AbortError')),
        expectedCode: 'NETWORK_ERROR',
      },
      {
        name: '503 server error during /auth/me',
        meResponse: () =>
          Promise.resolve(
            new Response(
              JSON.stringify({
                success: false,
                error: { code: 'SERVICE_UNAVAILABLE', message: 'DB temporarily down' },
              }),
              { status: 503, headers: { 'content-type': 'application/json' } }
            )
          ),
        expectedCode: 'SERVICE_UNAVAILABLE',
      },
      {
        name: '500 server error during /auth/refresh',
        meResponse: () =>
          Promise.resolve(
            new Response(
              JSON.stringify({
                success: false,
                error: { code: 'TOKEN_EXPIRED', message: 'Access token has expired.' },
              }),
              { status: 401, headers: { 'content-type': 'application/json' } }
            )
          ),
        refreshResponse: () =>
          Promise.resolve(
            new Response(
              JSON.stringify({
                success: false,
                error: { code: 'INTERNAL_ERROR', message: 'Internal failure' },
              }),
              { status: 500, headers: { 'content-type': 'application/json' } }
            )
          ),
        expectedCode: 'INTERNAL_ERROR',
      },
    ];

    for (const scenario of scenarios) {
      const onSessionExpired = vi.fn();
      const mockFetch = vi.fn(async (url) => {
        if (url.endsWith('/auth/me')) {
          return scenario.meResponse();
        }
        if (url.endsWith('/auth/refresh') && scenario.refreshResponse) {
          return scenario.refreshResponse();
        }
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
          locks: createMockWebLocks(),
          BroadcastChannelImpl: null,
        }),
      });
      client.setOnSessionExpired(onSessionExpired);

      await expect(client.get('/companies')).rejects.toMatchObject({
        name: 'ApiClientError',
        code: scenario.expectedCode,
      });

      expect(onSessionExpired).not.toHaveBeenCalled();
    }
  });

  it('triggers refresh ONLY on 401 TOKEN_EXPIRED and not on 401 UNAUTHORIZED or 403 FORBIDDEN', async () => {
    for (const errCase of [
      { status: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' },
      { status: 403, code: 'FORBIDDEN', message: 'Access denied.' },
    ]) {
      const mockFetch = vi.fn(async () => {
        return new Response(
          JSON.stringify({ success: false, error: { code: errCase.code, message: errCase.message } }),
          { status: errCase.status, headers: { 'content-type': 'application/json' } }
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

      await expect(client.get('/companies')).rejects.toMatchObject({
        status: errCase.status,
        code: errCase.code,
      });

      // Only the original /companies request; never calls /auth/me or /auth/refresh
      expect(mockFetch).toHaveBeenCalledTimes(1);
    }
  });
});
