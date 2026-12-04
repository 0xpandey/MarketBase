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

describe('apiClient CSRF, Web Locks & cross-tab refresh coordination', () => {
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

  it('deduplicates concurrent same-tab 401 TOKEN_EXPIRED requests into one /auth/refresh call', async () => {
    const locks = createMockWebLocks();
    const { MockBroadcastChannel, channels } = createMockBroadcastChannelFactory();
    const coordinator = createAuthRefreshCoordinator({
      locks,
      BroadcastChannelImpl: MockBroadcastChannel,
      now: () => 2000,
    });

    let accessValid = false;
    let refreshCalls = 0;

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
      now: () => 1000,
    });

    const [res1, res2] = await Promise.all([client.get('/auth/me'), client.get('/companies')]);

    expect(res1.data.url).toContain('/auth/me');
    expect(res2.data.url).toContain('/companies');
    expect(refreshCalls).toBe(1);
    expect(locks.request).toHaveBeenCalledWith(AUTH_REFRESH_LOCK_NAME, expect.any(Function));

    // Verify BroadcastChannel payload contains ONLY non-sensitive coordination metadata
    expect(channels[0].name).toBe(AUTH_BROADCAST_CHANNEL_NAME);
    expect(channels[0].postedMessages).toEqual([{ type: 'REFRESH_SUCCESS', refreshedAt: 2000 }]);
    const serialized = JSON.stringify(channels[0].postedMessages);
    expect(serialized).not.toContain('token');
    expect(serialized).not.toContain('csrf');
  });

  it('skips duplicate /auth/refresh across tabs when another tab already broadcast REFRESH_SUCCESS', async () => {
    const locks = createMockWebLocks();
    const { MockBroadcastChannel } = createMockBroadcastChannelFactory();

    let currentTime = 1000;
    const tabACoordinator = createAuthRefreshCoordinator({
      locks,
      BroadcastChannelImpl: MockBroadcastChannel,
      now: () => currentTime,
    });
    const tabBCoordinator = createAuthRefreshCoordinator({
      locks,
      BroadcastChannelImpl: MockBroadcastChannel,
      now: () => currentTime,
    });

    // Simulate Tab A refreshing at t=1500 after Tab B's request failed at t=1000
    currentTime = 1500;
    const tabAPerformRefresh = vi.fn().mockResolvedValue(undefined);
    await tabACoordinator.coordinateRefresh(1000, tabAPerformRefresh);
    expect(tabAPerformRefresh).toHaveBeenCalledTimes(1);

    // Tab B acquires the lock for its t=1000 failure; sees lastBroadcastRefreshAt (1500) > 1000
    const tabBPerformRefresh = vi.fn().mockResolvedValue(undefined);
    const result = await tabBCoordinator.coordinateRefresh(1000, tabBPerformRefresh);

    expect(result).toEqual({ refreshedByOtherTab: true });
    expect(tabBPerformRefresh).not.toHaveBeenCalled();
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

    await expect(client.get('/auth/me')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 401,
      code: 'WEB_LOCKS_UNAVAILABLE',
    });

    // Must NOT fall back to calling /auth/refresh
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
      await client.get('/auth/me');
      expect.unreachable('Expected refresh failure to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      expect(err.code).toBe('TOKEN_REUSE_DETECTED');
    }

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });
});
