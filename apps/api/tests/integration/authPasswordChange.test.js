import { Writable } from 'node:stream';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import {
  REFRESH_TOKEN_REVOCATION_REASONS,
  RefreshToken,
} from '../../src/modules/auth/refreshToken.model.js';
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
  LOG_LEVEL: 'info',
  JWT_ACCESS_SECRET: 'integration_test_jwt_access_secret_min_32_chars',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
  CSRF_SECRET: 'integration_test_csrf_hmac_secret_min_32_chars',
});

const CRM_ORIGIN = 'http://localhost:5173';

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

describe('Self-Service Password Change (PATCH /api/v1/auth/password integration)', () => {
  let logOutput = '';
  const logStream = new Writable({
    write(chunk, _encoding, callback) {
      logOutput += chunk.toString();
      callback();
    },
  });
  const logger = pino({ level: 'info' }, logStream);
  const app = createApp({ config: testConfig, logger });

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Promise.all([User.syncIndexes(), RefreshToken.syncIndexes()]);
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    logOutput = '';
    await Promise.all([User.deleteMany({}), RefreshToken.deleteMany({})]);
  });

  afterAll(async () => {
    assertIsolatedTestDb();
    await Promise.all([User.deleteMany({}), RefreshToken.deleteMany({})]);
    await disconnectTestDb();
  });

  async function createAndLoginUser(password = 'InitialPassword#2026!') {
    const passwordHash = await hashPassword(password);
    const user = await User.create({
      name: 'Priya Sharma',
      email: 'priya@marketpulse.local',
      passwordHash,
      role: USER_ROLES.SALES_REP,
      isActive: true,
    });

    const csrfRes = await request(app)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', CRM_ORIGIN);
    const csrfToken = csrfRes.body.data.csrfToken;

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'priya@marketpulse.local', password });

    expect(loginRes.status).toBe(200);
    const accessToken = extractCookieValue(loginRes.headers['set-cookie'], 'mp_access_token');
    const refreshToken = extractCookieValue(loginRes.headers['set-cookie'], 'mp_refresh_token');
    const nextCsrf = extractCookieValue(loginRes.headers['set-cookie'], 'mp_csrf');

    return {
      user,
      accessToken,
      refreshToken,
      csrfToken: nextCsrf,
      cookieHeader: [
        `mp_access_token=${accessToken}`,
        `mp_csrf=${nextCsrf}`,
      ],
    };
  }

  it('rejects unauthenticated, missing/invalid CSRF, and disallowed Origin requests', async () => {
    const session = await createAndLoginUser();

    // Unauthenticated (no access cookie)
    const unauthRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_csrf=${session.csrfToken}`])
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'UpdatedPassword#2026!',
        confirmPassword: 'UpdatedPassword#2026!',
      });
    expect(unauthRes.status).toBe(401);

    // Missing CSRF header
    const noCsrfRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', session.cookieHeader)
      .send({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'UpdatedPassword#2026!',
        confirmPassword: 'UpdatedPassword#2026!',
      });
    expect(noCsrfRes.status).toBe(403);

    // Disallowed Origin (ERP origin)
    const badOriginRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', 'http://localhost:5174')
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'UpdatedPassword#2026!',
        confirmPassword: 'UpdatedPassword#2026!',
      });
    expect(badOriginRes.status).toBe(403);
  });

  it('validates incorrect current password, weak/oversized passwords, confirmation mismatch, reuse, and unexpected fields', async () => {
    const session = await createAndLoginUser();

    // Unexpected field
    const unexpectedRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'UpdatedPassword#2026!',
        confirmPassword: 'UpdatedPassword#2026!',
        role: 'admin',
      });
    expect(unexpectedRes.status).toBe(400);
    expect(unexpectedRes.body.error.code).toBe('VALIDATION_ERROR');

    // Weak password (<12 chars)
    const weakRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'short',
        confirmPassword: 'short',
      });
    expect(weakRes.status).toBe(400);

    // Oversized password (>72 UTF-8 bytes)
    const oversized = 'A'.repeat(73);
    const oversizedRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: 'InitialPassword#2026!',
        newPassword: oversized,
        confirmPassword: oversized,
      });
    expect(oversizedRes.status).toBe(400);

    // Mismatched confirmation
    const mismatchRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'UpdatedPassword#2026!',
        confirmPassword: 'DifferentPassword#2026!',
      });
    expect(mismatchRes.status).toBe(400);

    // Wrong current password
    const wrongCurrentRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: 'WrongCurrentPassword#2026!',
        newPassword: 'UpdatedPassword#2026!',
        confirmPassword: 'UpdatedPassword#2026!',
      });
    expect(wrongCurrentRes.status).toBe(401);
    expect(wrongCurrentRes.body.error.code).toBe('INVALID_CREDENTIALS');

    // Reuse of current password
    const reuseRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'InitialPassword#2026!',
        confirmPassword: 'InitialPassword#2026!',
      });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('changes password, revokes all refresh sessions, invalidates old access tokens, allows immediate re-login, and never logs secrets', async () => {
    const oldPassword = 'InitialPassword#2026!';
    const newPassword = 'RotatedPassword#2026!';
    const session = await createAndLoginUser(oldPassword);

    // Create a second active session for the same user to verify all families are revoked
    const secondCsrfRes = await request(app)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', CRM_ORIGIN);
    const secondCsrf = secondCsrfRes.body.data.csrfToken;
    const secondLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_csrf=${secondCsrf}`])
      .set('X-CSRF-Token', secondCsrf)
      .send({ email: 'priya@marketpulse.local', password: oldPassword });
    const secondRefreshToken = extractCookieValue(
      secondLoginRes.headers['set-cookie'],
      'mp_refresh_token'
    );

    const changeRes = await request(app)
      .patch('/api/v1/auth/password')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        currentPassword: oldPassword,
        newPassword,
        confirmPassword: newPassword,
      });

    expect(changeRes.status).toBe(200);
    expect(changeRes.body.success).toBe(true);
    expect(changeRes.body.data.requiresReauthentication).toBe(true);
    expect(JSON.stringify(changeRes.body)).not.toContain('passwordHash');

    // Old access token is immediately rejected (even in the same Unix second)
    const oldMeRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`mp_access_token=${session.accessToken}`]);
    expect(oldMeRes.status).toBe(401);
    expect(oldMeRes.body.error.code).toBe('TOKEN_INVALIDATED');

    // All refresh token families for the user are revoked
    const tokens = await RefreshToken.find({ user: session.user._id });
    expect(tokens).toHaveLength(2);
    expect(tokens.every((t) => t.isRevoked === true)).toBe(true);
    expect(
      tokens.every((t) => t.revokedReason === REFRESH_TOKEN_REVOCATION_REASONS.PASSWORD_CHANGE)
    ).toBe(true);

    const oldRefreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [
        `mp_refresh_token=${secondRefreshToken}`,
        `mp_csrf=${session.csrfToken}`,
      ])
      .set('X-CSRF-Token', session.csrfToken);
    expect(oldRefreshRes.status).toBe(401);

    // Immediate post-change login with OLD password fails
    const reLoginCsrfRes = await request(app)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', CRM_ORIGIN);
    const reLoginCsrf = reLoginCsrfRes.body.data.csrfToken;

    const oldPassLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_csrf=${reLoginCsrf}`])
      .set('X-CSRF-Token', reLoginCsrf)
      .send({ email: 'priya@marketpulse.local', password: oldPassword });
    expect(oldPassLoginRes.status).toBe(401);

    // Immediate post-change login with NEW password succeeds and new access/refresh tokens work
    const newPassLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_csrf=${reLoginCsrf}`])
      .set('X-CSRF-Token', reLoginCsrf)
      .send({ email: 'priya@marketpulse.local', password: newPassword });
    expect(newPassLoginRes.status).toBe(200);

    const newAccess = extractCookieValue(newPassLoginRes.headers['set-cookie'], 'mp_access_token');
    const newRefresh = extractCookieValue(
      newPassLoginRes.headers['set-cookie'],
      'mp_refresh_token'
    );
    const newCsrf = extractCookieValue(newPassLoginRes.headers['set-cookie'], 'mp_csrf');

    const newMeRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`mp_access_token=${newAccess}`]);
    expect(newMeRes.status).toBe(200);
    expect(newMeRes.body.data.user.email).toBe('priya@marketpulse.local');

    const newRefreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_refresh_token=${newRefresh}`, `mp_csrf=${newCsrf}`])
      .set('X-CSRF-Token', newCsrf);
    expect(newRefreshRes.status).toBe(200);

    // Verify neither plaintext passwords nor password hashes leaked into logs
    expect(logOutput).not.toContain(oldPassword);
    expect(logOutput).not.toContain(newPassword);
    expect(logOutput).not.toContain('$2b$');
  });
});
