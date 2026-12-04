import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { hashPassword } from '../../src/modules/auth/password.utils.js';
import {
  REFRESH_TOKEN_REVOCATION_REASONS,
  RefreshToken,
} from '../../src/modules/auth/refreshToken.model.js';
import {
  generateOpaqueRefreshToken,
  hashRefreshToken,
} from '../../src/modules/auth/refreshToken.utils.js';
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
  JWT_ACCESS_SECRET: 'refresh_integration_jwt_access_secret_min_32_chars',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
  CSRF_SECRET: 'refresh_integration_csrf_hmac_secret_min_32_chars',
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

describe('Refresh token lifecycle, rotation & reuse detection (MongoDB rs0 integration)', () => {
  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await User.syncIndexes();
    await RefreshToken.syncIndexes();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await RefreshToken.deleteMany({});
    await User.deleteMany({});
  });

  afterAll(async () => {
    assertIsolatedTestDb();
    await RefreshToken.deleteMany({});
    await User.deleteMany({});
    await disconnectTestDb();
  });

  async function createAndLoginUser({
    email = 'refresh.user@marketpulse.local',
    password = 'RefreshUser#2026!',
    role = USER_ROLES.SALES_REP,
  } = {}) {
    const app = createApp({ config: testConfig });
    const passwordHash = await hashPassword(password);
    const user = await User.create({
      name: 'Refresh User',
      email,
      passwordHash,
      role,
      isActive: true,
    });

    const csrfRes = await request(app)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', 'http://localhost:5173');
    const csrfToken = csrfRes.body.data.csrfToken;

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ email, password });

    expect(loginRes.status).toBe(200);

    const rawRefreshToken = extractCookieValue(loginRes.headers['set-cookie'], 'mp_refresh_token');
    const accessToken = extractCookieValue(loginRes.headers['set-cookie'], 'mp_access_token');
    const rotatedCsrf = extractCookieValue(loginRes.headers['set-cookie'], 'mp_csrf');

    return { app, user, rawRefreshToken, accessToken, csrfToken: rotatedCsrf, loginRes };
  }

  it('stores only SHA-256 tokenHash on login and atomically rotates refresh token on POST /api/v1/auth/refresh', async () => {
    const { app, user, rawRefreshToken, csrfToken, loginRes } = await createAndLoginUser();

    const refreshCookieHeader = findSetCookieHeader(
      loginRes.headers['set-cookie'],
      'mp_refresh_token'
    );
    expect(refreshCookieHeader).toContain('HttpOnly');
    expect(refreshCookieHeader).toContain('SameSite=Lax');
    expect(refreshCookieHeader).toContain('Path=/api/v1/auth');

    const storedInitial = await RefreshToken.findOne({
      tokenHash: hashRefreshToken(rawRefreshToken),
    });
    expect(storedInitial).toBeTruthy();
    expect(storedInitial.tokenHash).not.toBe(rawRefreshToken);
    expect(storedInitial.isRevoked).toBe(false);

    // Update DB role to verify refresh resolves current DB role rather than old token claims
    await User.findByIdAndUpdate(user._id, { role: USER_ROLES.SALES_MANAGER });

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(refreshRes.body.data.user.role).toBe(USER_ROLES.SALES_MANAGER);
    expect(refreshRes.body.data.refreshToken).toBeUndefined();
    expect(refreshRes.body.data.accessToken).toBeUndefined();

    const nextRawRefreshToken = extractCookieValue(
      refreshRes.headers['set-cookie'],
      'mp_refresh_token'
    );
    expect(nextRawRefreshToken).toMatch(/^[a-f0-9]{96}$/);
    expect(nextRawRefreshToken).not.toBe(rawRefreshToken);

    const oldTokenDoc = await RefreshToken.findById(storedInitial._id);
    expect(oldTokenDoc.isRevoked).toBe(true);
    expect(oldTokenDoc.revokedReason).toBe(REFRESH_TOKEN_REVOCATION_REASONS.ROTATED);
    expect(oldTokenDoc.replacedByTokenHash).toBe(hashRefreshToken(nextRawRefreshToken));

    const newTokenDoc = await RefreshToken.findOne({
      tokenHash: hashRefreshToken(nextRawRefreshToken),
    });
    expect(newTokenDoc).toBeTruthy();
    expect(newTokenDoc.familyId).toBe(storedInitial.familyId);
    expect(newTokenDoc.isRevoked).toBe(false);
  });

  it('rejects expired, malformed, unknown, and revoked refresh tokens and clears cookies', async () => {
    const { app, user, rawRefreshToken, csrfToken } = await createAndLoginUser();

    // 1. Malformed token
    const malformedRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', ['mp_refresh_token=not-valid', `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(malformedRes.status).toBe(401);
    expect(findSetCookieHeader(malformedRes.headers['set-cookie'], 'mp_refresh_token')).toContain(
      'mp_refresh_token=;'
    );

    // 2. Unknown valid-format token
    const unknownToken = generateOpaqueRefreshToken();
    const unknownRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${unknownToken}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(unknownRes.status).toBe(401);

    // 3. Expired token
    const expiredRaw = generateOpaqueRefreshToken();
    await RefreshToken.create({
      user: user._id,
      tokenHash: hashRefreshToken(expiredRaw),
      familyId: crypto.randomUUID(),
      expiresAt: new Date(Date.now() - 10_000),
    });
    const expiredRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${expiredRaw}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(expiredRes.status).toBe(401);

    // 4. Logout-revoked token
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(logoutRes.status).toBe(204);
    expect(findSetCookieHeader(logoutRes.headers['set-cookie'], 'mp_refresh_token')).toContain(
      'mp_refresh_token=;'
    );

    const revokedDoc = await RefreshToken.findOne({
      tokenHash: hashRefreshToken(rawRefreshToken),
    });
    expect(revokedDoc.isRevoked).toBe(true);
    expect(revokedDoc.revokedReason).toBe(REFRESH_TOKEN_REVOCATION_REASONS.LOGOUT);

    const reuseLogoutRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(reuseLogoutRes.status).toBe(401);
  });

  it('detects reuse of an already-rotated token (zero grace period) and revokes the entire token family', async () => {
    const { app, rawRefreshToken: token1, csrfToken } = await createAndLoginUser();

    // Legitimate rotation: token1 -> token2
    const rotateRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${token1}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(rotateRes.status).toBe(200);

    const token2 = extractCookieValue(rotateRes.headers['set-cookie'], 'mp_refresh_token');
    const csrf2 = extractCookieValue(rotateRes.headers['set-cookie'], 'mp_csrf');

    // Replay of already-rotated token1 -> triggers reuse detection and revokes token2's family
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${token1}`, `mp_csrf=${csrf2}`])
      .set('X-CSRF-Token', csrf2);

    expect(replayRes.status).toBe(401);
    expect(replayRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');
    expect(findSetCookieHeader(replayRes.headers['set-cookie'], 'mp_refresh_token')).toContain(
      'mp_refresh_token=;'
    );
    expect(findSetCookieHeader(replayRes.headers['set-cookie'], 'mp_access_token')).toContain(
      'mp_access_token=;'
    );

    const token2Doc = await RefreshToken.findOne({ tokenHash: hashRefreshToken(token2) });
    expect(token2Doc.isRevoked).toBe(true);
    expect(token2Doc.revokedReason).toBe(REFRESH_TOKEN_REVOCATION_REASONS.REUSE_DETECTED);

    // Subsequent attempt with token2 also fails
    const subsequentRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${token2}`, `mp_csrf=${csrf2}`])
      .set('X-CSRF-Token', csrf2);
    expect(subsequentRes.status).toBe(401);
    expect(subsequentRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');
  });

  it('rejects refresh for inactive or deleted user and revokes the token family', async () => {
    const { app, user, rawRefreshToken, csrfToken } = await createAndLoginUser();

    await User.findByIdAndUpdate(user._id, { isActive: false });
    const inactiveRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(inactiveRes.status).toBe(401);

    const revokedDoc = await RefreshToken.findOne({
      tokenHash: hashRefreshToken(rawRefreshToken),
    });
    expect(revokedDoc.isRevoked).toBe(true);

    // Deleted user case
    const second = await createAndLoginUser({ email: 'deleted.user@marketpulse.local' });
    await User.findByIdAndDelete(second.user._id);

    const deletedRes = await request(second.app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [
        `mp_refresh_token=${second.rawRefreshToken}`,
        `mp_csrf=${second.csrfToken}`,
      ])
      .set('X-CSRF-Token', second.csrfToken);
    expect(deletedRes.status).toBe(401);
  });

  it('allows only one concurrent refresh request to rotate a token and triggers reuse detection on the other', async () => {
    const { app, rawRefreshToken, csrfToken } = await createAndLoginUser();

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
        .set('X-CSRF-Token', csrfToken),
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
        .set('X-CSRF-Token', csrfToken),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    const failed = resA.status === 401 ? resA : resB;
    expect(failed.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    // Verify all tokens in the family are now revoked
    const activeTokens = await RefreshToken.countDocuments({ isRevoked: false });
    expect(activeTokens).toBe(0);
  });

  it('rolls back partial rotation state when a database transaction error occurs', async () => {
    const { app, rawRefreshToken, csrfToken } = await createAndLoginUser();
    const initialHash = hashRefreshToken(rawRefreshToken);

    const createSpy = vi
      .spyOn(RefreshToken, 'create')
      .mockRejectedValueOnce(new Error('Simulated DB write failure'));

    try {
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
        .set('X-CSRF-Token', csrfToken);

      expect(res.status).toBe(500);
    } finally {
      createSpy.mockRestore();
    }

    // Original token must still be unrevoked because the transaction rolled back
    const tokenDoc = await RefreshToken.findOne({ tokenHash: initialHash });
    expect(tokenDoc).toBeTruthy();
    expect(tokenDoc.isRevoked).toBe(false);
    expect(tokenDoc.replacedByTokenHash).toBeUndefined();
  });

  it('enforces CSRF protection and CRM origin isolation on POST /api/v1/auth/refresh', async () => {
    const { app, rawRefreshToken, csrfToken } = await createAndLoginUser();

    const noCsrfRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`]);
    expect(noCsrfRes.status).toBe(403);
    expect(noCsrfRes.body.error.code).toBe('CSRF_INVALID');

    const erpOriginRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5174')
      .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(erpOriginRes.status).toBe(403);
    expect(erpOriginRes.body.error.code).toBe('CORS_ORIGIN_DENIED');

    const evilOriginRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://evil.example.com')
      .set('Cookie', [`mp_refresh_token=${rawRefreshToken}`, `mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(evilOriginRes.status).toBe(403);
    expect(evilOriginRes.body.error.code).toBe('CORS_ORIGIN_DENIED');
  });
});
