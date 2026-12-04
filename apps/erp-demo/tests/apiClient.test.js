import { describe, expect, it, vi } from 'vitest';
import { loadErpEnv } from '../src/config/env.js';
import { ApiClientError, createApiClient } from '../src/services/apiClient.js';

describe('apps/erp-demo env & apiClient', () => {
  it('validates VITE_API_BASE_URL', () => {
    const env = loadErpEnv({ VITE_API_BASE_URL: 'http://localhost:5000/api/v1' });
    expect(env.apiBaseUrl).toBe('http://localhost:5000/api/v1');

    expect(() => loadErpEnv({})).toThrow(/Missing required environment variable VITE_API_BASE_URL/);
  });

  it('handles successful JSON responses with credentials: include', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: mockFetch,
    });

    const res = await client.get('/activities/demo-companies');
    expect(res).toEqual({ success: true, data: [] });
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/v1/activities/demo-companies',
      expect.objectContaining({ credentials: 'include' })
    );
  });

  it('normalizes HTTP errors and network failures', async () => {
    const errClient = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: false, error: { code: 'FORBIDDEN', message: 'Bad origin' } }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        })
      ),
    });

    await expect(errClient.get('/activities/demo-companies')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Bad origin',
    });

    const netClient = createApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      fetchImpl: vi.fn().mockRejectedValue(new Error('Network down')),
    });

    await expect(netClient.get('/activities/demo-companies')).rejects.toBeInstanceOf(ApiClientError);
    await expect(netClient.get('/activities/demo-companies')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });
});
