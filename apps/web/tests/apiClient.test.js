import { describe, expect, it, vi } from 'vitest';
import { loadWebEnv } from '../src/config/env.js';
import { ApiClientError, createApiClient } from '../src/services/apiClient.js';

describe('apps/web env & apiClient', () => {
  it('validates VITE_API_BASE_URL and rejects missing/invalid URLs', () => {
    const env = loadWebEnv({
      VITE_API_BASE_URL: 'http://localhost:5000/api/v1/',
      VITE_SOCKET_URL: 'http://localhost:5000',
    });

    expect(env.apiBaseUrl).toBe('http://localhost:5000/api/v1');
    expect(env.socketUrl).toBe('http://localhost:5000');

    expect(() => loadWebEnv({})).toThrow(/Missing required environment variable VITE_API_BASE_URL/);
    expect(() => loadWebEnv({ VITE_API_BASE_URL: 'ftp://localhost:5000' })).toThrow(
      /protocol must be http: or https:/
    );
  });

  it('sends credentials: include and parses successful JSON responses', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { status: 'ok' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
    });

    const result = await client.get('/health');

    expect(result).toEqual({ success: true, data: { status: 'ok' } });
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/v1/health',
      expect.objectContaining({
        method: 'GET',
        credentials: 'include',
      })
    );
  });

  it('normalizes 4xx API errors and sanitizes 5xx server errors', async () => {
    const client400 = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid payload.',
              requestId: 'req_123',
            },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } }
        )
      ),
    });

    await expect(client400.post('/test', { a: 1 })).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid payload.',
      requestId: 'req_123',
    });

    const client500 = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: 'INTERNAL_ERROR', message: 'MongoDB stack details' },
          }),
          { status: 500, headers: { 'content-type': 'application/json' } }
        )
      ),
    });

    await expect(client500.get('/health')).rejects.toMatchObject({
      status: 500,
      message: 'A server error occurred. Please try again later.',
    });
  });

  it('handles network failures and non-JSON responses safely', async () => {
    const networkClient = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    });

    await expect(networkClient.get('/health')).rejects.toBeInstanceOf(ApiClientError);
    await expect(networkClient.get('/health')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });

    const htmlClient = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: vi.fn().mockResolvedValue(
        new Response('<html><body>OK</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      ),
    });

    await expect(htmlClient.get('/health')).rejects.toMatchObject({
      status: 200,
      code: 'INVALID_RESPONSE',
    });
  });
});
