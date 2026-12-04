import http from 'node:http';
import { io as createSocketClient } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import {
  SOCKET_IO_PATH,
  initSocketServer,
  setSocketIoInstance,
} from '../../src/socket/socketServer.js';
import {
  assertIsolatedTestDb,
  connectTestDb,
  disconnectTestDb,
} from '../setup/testDb.js';

const testConfig = loadEnvConfig({
  NODE_ENV: 'test',
  MONGODB_TEST_URI:
    process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
  LOG_LEVEL: 'silent',
  JWT_ACCESS_SECRET: 'security_hardening_jwt_secret_minimum_32_chars',
  CSRF_SECRET: 'security_hardening_csrf_secret_minimum_32_chars',
  CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
});

const CRM_ORIGIN = 'http://localhost:5173';
const ERP_ORIGIN = 'http://localhost:5174';
const PASSWORD_HASH = '$2b$12$abcdefghijklmnopqrstuvwxyz0123456789012345678901234';

describe('Security Hardening: CRM vs ERP Origin Isolation (Part 15)', () => {
  let app;
  let httpServer;
  let io;
  let baseUrl;
  let user;
  let accessToken;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    assertIsolatedTestDb();

    await User.deleteMany({ email: 'sec.hardening@marketpulse.test' });
    user = await User.create({
      name: 'Security Test User',
      email: 'sec.hardening@marketpulse.test',
      passwordHash: PASSWORD_HASH,
      role: USER_ROLES.ADMIN,
      isActive: true,
    });

    accessToken = signAccessToken(
      { sub: String(user._id), role: user.role },
      {
        secret: testConfig.jwtAccessSecret,
        expiresInSeconds: testConfig.jwtAccessExpiresInSeconds,
      }
    );

    app = createApp({ config: testConfig });
    httpServer = http.createServer(app);
    io = initSocketServer(httpServer, { config: testConfig });

    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', resolve);
    });
    const addr = httpServer.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    setSocketIoInstance(null);
    if (io) {
      await new Promise((resolve) => io.close(resolve));
    }
    if (httpServer && httpServer.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    assertIsolatedTestDb();
    await User.deleteMany({ email: 'sec.hardening@marketpulse.test' });
    await disconnectTestDb();
  });

  it('allows ERP origin on /api/v1/activities/demo-companies without credentials', async () => {
    const res = await request(app)
      .get('/api/v1/activities/demo-companies')
      .set('Origin', ERP_ORIGIN);

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(ERP_ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('rejects ERP origin on CRM REST routes (/api/v1/companies, /api/v1/auth/me, /api/v1/health)', async () => {
    const companiesRes = await request(app)
      .get('/api/v1/companies')
      .set('Origin', ERP_ORIGIN)
      .set('Cookie', [`mp_access_token=${accessToken}`]);

    expect(companiesRes.status).toBe(403);
    expect(companiesRes.body.error.code).toBe('CORS_ORIGIN_DENIED');

    const authMeRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Origin', ERP_ORIGIN)
      .set('Cookie', [`mp_access_token=${accessToken}`]);

    expect(authMeRes.status).toBe(403);
    expect(authMeRes.body.error.code).toBe('CORS_ORIGIN_DENIED');

    const healthRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', ERP_ORIGIN);

    expect(healthRes.status).toBe(403);
    expect(healthRes.body.error.code).toBe('CORS_ORIGIN_DENIED');
  });

  it('allows CRM origin on CRM routes with credentials: true', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_access_token=${accessToken}`]);

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(CRM_ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('rejects ERP origin on Socket.IO handshake while allowing CRM origin', async () => {
    await expect(
      new Promise((resolve, reject) => {
        const socket = createSocketClient(baseUrl, {
          path: SOCKET_IO_PATH,
          transports: ['polling'],
          extraHeaders: {
            Origin: ERP_ORIGIN,
            Cookie: `mp_access_token=${accessToken}`,
          },
          reconnection: false,
        });

        const timer = setTimeout(() => {
          socket.disconnect();
          reject(new Error('Timed out waiting for Socket.IO rejection'));
        }, 4000);

        socket.once('connect', () => {
          clearTimeout(timer);
          socket.disconnect();
          resolve('connected');
        });
        socket.once('connect_error', (err) => {
          clearTimeout(timer);
          socket.disconnect();
          reject(err);
        });
      })
    ).rejects.toThrow();

    const connected = await new Promise((resolve, reject) => {
      const socket = createSocketClient(baseUrl, {
        path: SOCKET_IO_PATH,
        transports: ['polling'],
        extraHeaders: {
          Origin: CRM_ORIGIN,
          Cookie: `mp_access_token=${accessToken}`,
        },
        reconnection: false,
      });

      const timer = setTimeout(() => {
        socket.disconnect();
        reject(new Error('Timed out waiting for CRM Socket.IO connection'));
      }, 4000);

      socket.once('connect', () => {
        clearTimeout(timer);
        socket.disconnect();
        resolve(true);
      });
      socket.once('connect_error', (err) => {
        clearTimeout(timer);
        socket.disconnect();
        reject(err);
      });
    });

    expect(connected).toBe(true);
  });
});
