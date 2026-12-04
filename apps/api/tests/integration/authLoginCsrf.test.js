import { Writable } from 'node:stream';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { hashPassword } from '../../src/modules/auth/password.utils.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import {
  assertIsolatedTestDb,
  connectTestDb,
  disconnectTestDb,
} from '../setup/testDb.js';

const testConfig = loadEnvConfig({
  NODE_ENV: 'test',
  PORT: '5000',
  MONGODB_TEST_URI:
    process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/marketpulse_test?replicaSet=rs0',
  CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  JWT_ACCESS_SECRET: 'integration_test_jwt_access_secret_min_32_chars',
  JWT_ACCESS_EXPIRES_IN: '15m',
  CSRF_SECRET: 'integration_test_csrf_hmac_secret_min_32_chars',
});

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) {
    return null;
  }
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((header) => header.startsWith(prefix));
  if (!match) {
    return null;
  }
  return match.slice(prefix.length).split(';')[0];
}

function findSetCookieHeader(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) {
    return null;
  }
  return setCookieHeaders.find((header) => header.startsWith(`${cookieName}=`)) || null;
}

describe('Auth login, access tokens & CSRF (HTTP + MongoDB integration)', () => {
  const app = createApp({ config: testConfig });

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await User.syncIndexes();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await User.deleteMany({});
  });

  afterAll(async () => {
    assertIsolatedTestDb();
    await User.deleteMany({});
    await disconnectTestDb();
  });

  async function createTestUser({
    name = 'Aarav Mehta',
    email = 'aarav@marketpulse.local',
    password = 'StrongPassword#2026!',
    role = USER_ROLES.SALES_REP,
    isActive = true,
  } = {}) {
    const passwordHash = await hashPassword(password);
    return User.create({
      name,
      email,
      passwordHash,
      role,
      isActive,
    });
  }

  it('issues mp_csrf cookie on GET /api/v1/auth/csrf-token and rejects bad origins', async () => {
    const res = await request(app)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', 'http://localhost:5173');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.csrfToken).toMatch(/^[a-f0-9]{64}\.[a-f0-9]{64}$/);

    const csrfCookieHeader = findSetCookieHeader(res.headers['set-cookie'], 'mp_csrf');
    expect(csrfCookieHeader).toBeTruthy();
    expect(csrfCookieHeader).not.toContain('HttpOnly');
    expect(csrfCookieHeader).toContain('SameSite=Lax');
    expect(csrfCookieHeader).toContain('Path=/');

    const badOriginRes = await request(app)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', 'https://attacker.example.com');

    expect(badOriginRes.status).toBe(403);
  });

  it('rejects login when CSRF token is missing, mismatched, or forged', async () => {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const validCsrf = csrfRes.body.data.csrfToken;

    const missingHeader = await agent.post('/api/v1/auth/login').send({
      email: 'aarav@marketpulse.local',
      password: 'StrongPassword#2026!',
    });
    expect(missingHeader.status).toBe(403);
    expect(missingHeader.body.error.code).toBe('CSRF_INVALID');

    const flippedLastChar = validCsrf.endsWith('0') ? '1' : '0';
    const mismatchedHeader = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', `${validCsrf.slice(0, -1)}${flippedLastChar}`)
      .send({
        email: 'aarav@marketpulse.local',
        password: 'StrongPassword#2026!',
      });
    expect(mismatchedHeader.status).toBe(403);
    expect(mismatchedHeader.body.error.code).toBe('CSRF_INVALID');

    const forged = 'a'.repeat(64) + '.' + 'b'.repeat(64);
    const forgedRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Cookie', [`mp_csrf=${forged}`])
      .set('X-CSRF-Token', forged)
      .send({
        email: 'aarav@marketpulse.local',
        password: 'StrongPassword#2026!',
      });
    expect(forgedRes.status).toBe(403);
    expect(forgedRes.body.error.code).toBe('CSRF_INVALID');
  });

  it('enforces strict login body validation and rejects unexpected or NoSQL operator fields', async () => {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const csrfToken = csrfRes.body.data.csrfToken;

    const unexpectedFieldRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: 'aarav@marketpulse.local',
        password: 'StrongPassword#2026!',
        role: 'admin',
      });
    expect(unexpectedFieldRes.status).toBe(400);
    expect(unexpectedFieldRes.body.error.code).toBe('VALIDATION_ERROR');

    const nosqlOperatorRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: { $ne: null },
        password: 'StrongPassword#2026!',
      });
    expect(nosqlOperatorRes.status).toBe(400);
    expect(nosqlOperatorRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in active user with normalized email, sets HttpOnly cookie, updates lastLoginAt, and hides secrets', async () => {
    const user = await createTestUser({
      email: 'sales.rep@marketpulse.local',
      password: 'ValidUserPass#2026!',
      role: USER_ROLES.SALES_REP,
    });
    expect(user.lastLoginAt).toBeNull();

    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const csrfToken = csrfRes.body.data.csrfToken;

    const loginRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: '  SALES.REP@MarketPulse.Local  ',
        password: 'ValidUserPass#2026!',
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.user.email).toBe('sales.rep@marketpulse.local');
    expect(loginRes.body.data.user.role).toBe(USER_ROLES.SALES_REP);
    expect(loginRes.body.data.user.passwordHash).toBeUndefined();
    expect(loginRes.body.data.accessToken).toBeUndefined();

    const accessCookieHeader = findSetCookieHeader(
      loginRes.headers['set-cookie'],
      'mp_access_token'
    );
    expect(accessCookieHeader).toBeTruthy();
    expect(accessCookieHeader).toContain('HttpOnly');
    expect(accessCookieHeader).toContain('SameSite=Lax');
    expect(accessCookieHeader).toContain('Path=/api/v1');

    const updatedUser = await User.findById(user._id);
    expect(updatedUser.lastLoginAt).toBeInstanceOf(Date);
  });

  it('returns indistinguishable 401 INVALID_CREDENTIALS for wrong password and unknown email', async () => {
    await createTestUser({
      email: 'known@marketpulse.local',
      password: 'KnownPassword#2026!',
    });

    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const csrfToken = csrfRes.body.data.csrfToken;

    const wrongPwRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: 'known@marketpulse.local',
        password: 'WrongPassword#2026!',
      });

    const unknownEmailRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: 'unknown@marketpulse.local',
        password: 'WrongPassword#2026!',
      });

    expect(wrongPwRes.status).toBe(401);
    expect(unknownEmailRes.status).toBe(401);
    expect(wrongPwRes.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknownEmailRes.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPwRes.body.error.message).toBe(unknownEmailRes.body.error.message);
    expect(findSetCookieHeader(wrongPwRes.headers['set-cookie'], 'mp_access_token')).toBeNull();
    expect(findSetCookieHeader(unknownEmailRes.headers['set-cookie'], 'mp_access_token')).toBeNull();
  });

  it('rejects inactive accounts on login with 403 ACCOUNT_INACTIVE and sets no auth cookie', async () => {
    await createTestUser({
      email: 'inactive@marketpulse.local',
      password: 'InactiveUser#2026!',
      isActive: false,
    });

    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const csrfToken = csrfRes.body.data.csrfToken;

    const res = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: 'inactive@marketpulse.local',
        password: 'InactiveUser#2026!',
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(findSetCookieHeader(res.headers['set-cookie'], 'mp_access_token')).toBeNull();
  });

  it('protects GET /api/v1/auth/me against missing, invalid, expired, deactivated, and pre-password-change tokens', async () => {
    const user = await createTestUser({
      email: 'protected@marketpulse.local',
      password: 'ProtectedUser#2026!',
      role: USER_ROLES.MARKETING_MANAGER,
    });

    const unauthRes = await request(app).get('/api/v1/auth/me');
    expect(unauthRes.status).toBe(401);

    const invalidTokenRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', ['mp_access_token=not.a.valid.jwt']);
    expect(invalidTokenRes.status).toBe(401);

    const expiredToken = signAccessToken(
      { sub: String(user._id), role: user.role },
      {
        secret: testConfig.jwtAccessSecret,
        expiresInSeconds: 60,
        nowSec: Math.floor(Date.now() / 1000) - 120,
      }
    );
    const expiredRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`mp_access_token=${expiredToken}`]);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('TOKEN_EXPIRED');

    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfRes.body.data.csrfToken)
      .send({
        email: 'protected@marketpulse.local',
        password: 'ProtectedUser#2026!',
      });
    expect(loginRes.status).toBe(200);

    const meRes = await agent
      .get('/api/v1/auth/me')
      .set('X-User-Role', 'admin');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.role).toBe(USER_ROLES.MARKETING_MANAGER);

    // Token issued before passwordChangedAt must be rejected
    await User.findByIdAndUpdate(user._id, {
      passwordChangedAt: new Date(Date.now() + 5000),
    });
    const staleRes = await agent.get('/api/v1/auth/me');
    expect(staleRes.status).toBe(401);
    expect(staleRes.body.error.code).toBe('TOKEN_INVALIDATED');

    // Deactivated account must be rejected
    await User.findByIdAndUpdate(user._id, {
      passwordChangedAt: null,
      isActive: false,
    });
    const deactivatedRes = await agent.get('/api/v1/auth/me');
    expect(deactivatedRes.status).toBe(401);
  });

  it('clears mp_access_token cookie on POST /api/v1/auth/logout with CSRF protection', async () => {
    await createTestUser({
      email: 'logout@marketpulse.local',
      password: 'LogoutUser#2026!',
    });

    const logoutApp = createApp({ config: testConfig });
    const agent = request.agent(logoutApp);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfRes.body.data.csrfToken)
      .send({
        email: 'logout@marketpulse.local',
        password: 'LogoutUser#2026!',
      });
    expect(loginRes.status).toBe(200);

    const rotatedCsrf = extractCookieValue(loginRes.headers['set-cookie'], 'mp_csrf');

    const noCsrfLogout = await agent.post('/api/v1/auth/logout');
    expect(noCsrfLogout.status).toBe(403);

    const logoutRes = await agent
      .post('/api/v1/auth/logout')
      .set('X-CSRF-Token', rotatedCsrf);
    expect(logoutRes.status).toBe(204);

    const clearedCookie = findSetCookieHeader(logoutRes.headers['set-cookie'], 'mp_access_token');
    expect(clearedCookie).toBeTruthy();
    expect(clearedCookie).toContain('mp_access_token=;');
    expect(clearedCookie).toContain('Path=/api/v1');
    expect(clearedCookie).toContain('HttpOnly');

    const meAfterLogout = await agent.get('/api/v1/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('allows logout to clear cookies when access token is expired or missing (with valid CSRF)', async () => {
    const user = await createTestUser({
      email: 'expiredlogout@marketpulse.local',
      password: 'LogoutUser#2026!',
    });

    const logoutApp = createApp({ config: testConfig });
    const csrfRes = await request(logoutApp).get('/api/v1/auth/csrf-token');
    const csrfToken = csrfRes.body.data.csrfToken;

    // 1. Missing access token
    const missingTokenLogout = await request(logoutApp)
      .post('/api/v1/auth/logout')
      .set('Cookie', [`mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(missingTokenLogout.status).toBe(204);
    const clearedMissing = findSetCookieHeader(
      missingTokenLogout.headers['set-cookie'],
      'mp_access_token'
    );
    expect(clearedMissing).toContain('mp_access_token=;');
    expect(clearedMissing).toContain('Path=/api/v1');
    expect(clearedMissing).toContain('HttpOnly');
    expect(clearedMissing).toContain('SameSite=Lax');

    // 2. Expired access token
    const expiredToken = signAccessToken(
      { sub: String(user._id), role: user.role },
      {
        secret: testConfig.jwtAccessSecret,
        expiresInSeconds: 60,
        nowSec: Math.floor(Date.now() / 1000) - 120,
      }
    );
    const expiredTokenLogout = await request(logoutApp)
      .post('/api/v1/auth/logout')
      .set('Cookie', [`mp_csrf=${csrfToken}`, `mp_access_token=${expiredToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(expiredTokenLogout.status).toBe(204);
    const clearedExpired = findSetCookieHeader(
      expiredTokenLogout.headers['set-cookie'],
      'mp_access_token'
    );
    expect(clearedExpired).toContain('mp_access_token=;');
    expect(clearedExpired).toContain('Path=/api/v1');
    expect(clearedExpired).toContain('HttpOnly');
  });

  it('rejects pre-password-change token issued in the exact same Unix second as passwordChangedAt', async () => {
    const user = await createTestUser({
      email: 'samesecond@marketpulse.local',
      password: 'SameSecond#2026!',
    });

    const issuedSec = Math.floor(Date.now() / 1000);
    const sameSecondToken = signAccessToken(
      { sub: String(user._id), role: user.role },
      {
        secret: testConfig.jwtAccessSecret,
        expiresInSeconds: 900,
        nowSec: issuedSec,
      }
    );

    // Password changed 500ms later within the exact same Unix second
    await User.findByIdAndUpdate(user._id, {
      passwordChangedAt: new Date(issuedSec * 1000 + 500),
    });

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`mp_access_token=${sameSecondToken}`]);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALIDATED');
  });

  it('uses current database role rather than trusting stale JWT role claim', async () => {
    const user = await createTestUser({
      email: 'roleupdate@marketpulse.local',
      password: 'RoleUpdate#2026!',
      role: USER_ROLES.SALES_REP,
    });

    const tokenWithOldRole = signAccessToken(
      { sub: String(user._id), role: USER_ROLES.SALES_REP },
      { secret: testConfig.jwtAccessSecret }
    );

    await User.findByIdAndUpdate(user._id, { role: USER_ROLES.SALES_MANAGER });

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`mp_access_token=${tokenWithOldRole}`]);

    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe(USER_ROLES.SALES_MANAGER);
  });

  it('rejects untrusted Origin, null Origin, untrusted Referer, and malformed Referer on login and logout', async () => {
    const csrfRes = await request(app).get('/api/v1/auth/csrf-token');
    const csrfToken = csrfRes.body.data.csrfToken;

    const badOrigins = ['https://evil.example.com', 'null'];
    for (const origin of badOrigins) {
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('Cookie', [`mp_csrf=${csrfToken}`])
        .set('X-CSRF-Token', csrfToken)
        .send({ email: 'a@b.com', password: 'Password#2026!' });
      expect(loginRes.status).toBe(403);

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Origin', origin)
        .set('Cookie', [`mp_csrf=${csrfToken}`])
        .set('X-CSRF-Token', csrfToken);
      expect(logoutRes.status).toBe(403);
    }

    const badReferers = ['https://evil.example.com/attack', 'not-a-valid-url'];
    for (const referer of badReferers) {
      const res = await request(app)
        .post('/api/v1/auth/logout')
        .set('Referer', referer)
        .set('Cookie', [`mp_csrf=${csrfToken}`])
        .set('X-CSRF-Token', csrfToken);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    }
  });

  it('rejects ERP demo origin (5174) for CRM authentication, CSRF, and CRM routes while allowing public ERP ingestion', async () => {
    const isolatedApp = createApp({ config: testConfig });
    const erpOrigin = 'http://localhost:5174';

    const csrfFromErp = await request(isolatedApp)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', erpOrigin);
    expect(csrfFromErp.status).toBe(403);
    expect(csrfFromErp.body.error.code).toBe('CORS_ORIGIN_DENIED');

    const csrfFromCrm = await request(isolatedApp)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', 'http://localhost:5173');
    expect(csrfFromCrm.status).toBe(200);
    const csrfToken = csrfFromCrm.body.data.csrfToken;

    const loginFromErp = await request(isolatedApp)
      .post('/api/v1/auth/login')
      .set('Origin', erpOrigin)
      .set('Cookie', [`mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'a@b.com', password: 'Password#2026!' });
    expect(loginFromErp.status).toBe(403);
    expect(loginFromErp.body.error.code).toBe('CORS_ORIGIN_DENIED');

    const logoutFromErp = await request(isolatedApp)
      .post('/api/v1/auth/logout')
      .set('Origin', erpOrigin)
      .set('Cookie', [`mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(logoutFromErp.status).toBe(403);
    expect(logoutFromErp.body.error.code).toBe('CORS_ORIGIN_DENIED');

    const logoutFromErpReferer = await request(isolatedApp)
      .post('/api/v1/auth/logout')
      .set('Referer', 'http://localhost:5174/contact')
      .set('Cookie', [`mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(logoutFromErpReferer.status).toBe(403);
    expect(logoutFromErpReferer.body.error.code).toBe('ORIGIN_NOT_ALLOWED');

    // Public ERP ingestion route allows ERP origin without credentials
    const erpPublicRes = await request(isolatedApp)
      .get('/api/v1/activities/demo-companies')
      .set('Origin', erpOrigin);
    expect(erpPublicRes.status).toBe(200);
    expect(erpPublicRes.headers['access-control-allow-origin']).toBe(erpOrigin);
    expect(erpPublicRes.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('enforces login rate limiting (10 req / 15m -> 429 RATE_LIMITED on 11th request)', async () => {
    const rateLimitApp = createApp({ config: testConfig });
    const agent = request.agent(rateLimitApp);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const csrfToken = csrfRes.body.data.csrfToken;

    for (let i = 0; i < 10; i += 1) {
      const res = await agent
        .post('/api/v1/auth/login')
        .set('X-CSRF-Token', csrfToken)
        .send({
          email: 'nobody@marketpulse.local',
          password: 'WrongPassword#2026!',
        });
      expect(res.status).toBe(401);
      expect(res.headers['x-ratelimit-limit']).toBe('10');
    }

    const blockedRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: 'nobody@marketpulse.local',
        password: 'WrongPassword#2026!',
      });

    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.error.code).toBe('RATE_LIMITED');
    expect(blockedRes.headers['retry-after']).toBeDefined();
  }, 15000);

  it('never leaks passwords, password hashes, or tokens into HTTP logs', async () => {
    const logChunks = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        logChunks.push(chunk.toString('utf8'));
        callback();
      },
    });

    const testLogger = pino(
      {
        level: 'info',
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-csrf-token"]',
            'res.headers["set-cookie"]',
            '*.password',
            '*.passwordHash',
            '*.accessToken',
          ],
          censor: '[REDACTED]',
        },
      },
      memoryStream
    );

    const loggedApp = createApp({ config: testConfig, logger: testLogger });
    const plainPassword = 'SuperSecretLogCheck#2026!';
    const user = await createTestUser({
      email: 'logcheck@marketpulse.local',
      password: plainPassword,
    });
    const storedUser = await User.findById(user._id).select('+passwordHash');

    const agent = request.agent(loggedApp);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const csrfToken = csrfRes.body.data.csrfToken;

    const loginRes = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: 'logcheck@marketpulse.local',
        password: plainPassword,
      });
    const accessCookie = extractCookieValue(loginRes.headers['set-cookie'], 'mp_access_token');

    await agent.get('/api/v1/auth/me');

    const combinedLogs = logChunks.join('\n');
    expect(combinedLogs).not.toContain(plainPassword);
    expect(combinedLogs).not.toContain(storedUser.passwordHash);
    expect(combinedLogs).not.toContain(accessCookie);
    expect(combinedLogs).not.toContain(testConfig.jwtAccessSecret);
    expect(combinedLogs).not.toContain(testConfig.csrfSecret);
  });
});
