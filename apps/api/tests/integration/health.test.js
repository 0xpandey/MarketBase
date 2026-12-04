import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';

const testConfig = loadEnvConfig({
  NODE_ENV: 'test',
  PORT: '5000',
  MONGODB_TEST_URI: 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
  CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
  LOG_LEVEL: 'silent',
});

describe('Express app foundation (HTTP integration)', () => {
  const app = createApp({ config: testConfig });

  it('returns 503 SERVICE_UNAVAILABLE on GET /api/v1/health when DB is disconnected', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(503);
    expect(res.headers['x-request-id']).toMatch(/^req_/);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('returns 404 ROUTE_NOT_FOUND for unknown endpoints', async () => {
    const res = await request(app).get('/api/v1/unknown-route');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('enforces strict CORS allowlist and rejects disallowed origins', async () => {
    const allowedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');

    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const deniedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');

    expect(deniedRes.status).toBe(403);
    expect(deniedRes.body.error.code).toBe('CORS_ORIGIN_DENIED');
  });

  it('returns 400 INVALID_JSON on malformed JSON payload', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});
