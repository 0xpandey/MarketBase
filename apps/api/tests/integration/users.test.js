import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import {
  REFRESH_TOKEN_REVOCATION_REASONS,
  RefreshToken,
} from '../../src/modules/auth/refreshToken.model.js';
import { generateCsrfToken } from '../../src/modules/auth/csrf.utils.js';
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

describe('User Management APIs (/api/v1/users integration)', () => {
  const app = createApp({ config: testConfig });

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Promise.all([User.syncIndexes(), RefreshToken.syncIndexes()]);
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([User.deleteMany({}), RefreshToken.deleteMany({})]);
  });

  afterAll(async () => {
    assertIsolatedTestDb();
    await Promise.all([User.deleteMany({}), RefreshToken.deleteMany({})]);
    await disconnectTestDb();
  });

  async function createTestUser({
    name = 'Test User',
    email = 'user@marketpulse.local',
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

  function createSessionForUser(user) {
    const accessToken = signAccessToken(
      { sub: String(user._id), role: user.role },
      {
        secret: testConfig.jwtAccessSecret,
        expiresInSeconds: testConfig.jwtAccessExpiresInSeconds,
      }
    );
    const csrfToken = generateCsrfToken(testConfig.csrfSecret);
    return {
      accessToken,
      csrfToken,
      cookieHeader: [`mp_access_token=${accessToken}`, `mp_csrf=${csrfToken}`],
    };
  }

  async function loginAs(email, password = 'StrongPassword#2026!') {
    const csrfRes = await request(app)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', CRM_ORIGIN);
    const csrfToken = csrfRes.body.data.csrfToken;

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_csrf=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ email, password });

    expect(loginRes.status).toBe(200);
    const accessToken = extractCookieValue(loginRes.headers['set-cookie'], 'mp_access_token');
    const refreshToken = extractCookieValue(loginRes.headers['set-cookie'], 'mp_refresh_token');
    const nextCsrf = extractCookieValue(loginRes.headers['set-cookie'], 'mp_csrf');

    return {
      accessToken,
      refreshToken,
      csrfToken: nextCsrf,
      cookieHeader: [
        `mp_access_token=${accessToken}`,
        `mp_csrf=${nextCsrf}`,
      ],
    };
  }

  it('allows Admin to list users with pagination, search, role, and active filters without exposing secrets', async () => {
    const admin = await createTestUser({
      name: 'Admin One',
      email: 'admin1@marketpulse.local',
      role: USER_ROLES.ADMIN,
      isActive: true,
    });
    await createTestUser({
      name: 'Aarav Rep',
      email: 'aarav@marketpulse.local',
      role: USER_ROLES.SALES_REP,
      isActive: true,
    });
    await createTestUser({
      name: 'Meera Rep',
      email: 'meera@marketpulse.local',
      role: USER_ROLES.SALES_REP,
      isActive: false,
    });
    await createTestUser({
      name: 'Priya Manager',
      email: 'priya@marketpulse.local',
      role: USER_ROLES.MARKETING_MANAGER,
      isActive: true,
    });

    const adminSession = createSessionForUser(admin);

    const allRes = await request(app)
      .get('/api/v1/users?page=1&limit=2&sort=name')
      .set('Cookie', adminSession.cookieHeader);

    expect(allRes.status).toBe(200);
    expect(allRes.body.success).toBe(true);
    expect(allRes.body.data.users).toHaveLength(2);
    expect(allRes.body.meta).toEqual({
      page: 1,
      limit: 2,
      total: 4,
      totalPages: 2,
    });

    for (const user of allRes.body.data.users) {
      expect(user.passwordHash).toBeUndefined();
      expect(user.__v).toBeUndefined();
      expect(user.email).toBeTruthy();
    }

    const filterRes = await request(app)
      .get('/api/v1/users?role=sales_rep&isActive=false&search=meera')
      .set('Cookie', adminSession.cookieHeader);

    expect(filterRes.status).toBe(200);
    expect(filterRes.body.data.users).toHaveLength(1);
    expect(filterRes.body.data.users[0].email).toBe('meera@marketpulse.local');
    expect(filterRes.body.data.users[0].isActive).toBe(false);
  });

  it('restricts GET /api/v1/users for Sales Manager to active sales_rep directory with minimal fields and denies Sales Rep & Marketing Manager', async () => {
    await createTestUser({
      name: 'Admin User',
      email: 'admin@marketpulse.local',
      role: USER_ROLES.ADMIN,
    });
    const sm = await createTestUser({
      name: 'Sales Manager',
      email: 'sm@marketpulse.local',
      role: USER_ROLES.SALES_MANAGER,
    });
    const rep1 = await createTestUser({
      name: 'Active Rep',
      email: 'rep1@marketpulse.local',
      role: USER_ROLES.SALES_REP,
      isActive: true,
    });
    await createTestUser({
      name: 'Inactive Rep',
      email: 'rep2@marketpulse.local',
      role: USER_ROLES.SALES_REP,
      isActive: false,
    });
    const mm = await createTestUser({
      name: 'Marketing Mgr',
      email: 'mm@marketpulse.local',
      role: USER_ROLES.MARKETING_MANAGER,
    });

    const smSession = createSessionForUser(sm);
    const smRes = await request(app)
      .get('/api/v1/users?role=sales_rep')
      .set('Cookie', smSession.cookieHeader);

    expect(smRes.status).toBe(200);
    expect(smRes.body.data.users).toHaveLength(1);
    expect(smRes.body.data.users[0]).toEqual({
      id: expect.any(String),
      _id: expect.any(String),
      name: 'Active Rep',
      role: USER_ROLES.SALES_REP,
      isActive: true,
    });
    expect(smRes.body.data.users[0].email).toBeUndefined();
    expect(smRes.body.data.users[0].passwordHash).toBeUndefined();
    expect(smRes.body.data.users[0].lastLoginAt).toBeUndefined();

    // Sales Manager cannot probe non-sales_rep roles or inactive users
    const smAdminProbe = await request(app)
      .get('/api/v1/users?role=admin')
      .set('Cookie', smSession.cookieHeader);
    expect(smAdminProbe.status).toBe(403);

    const smInactiveProbe = await request(app)
      .get('/api/v1/users?isActive=false')
      .set('Cookie', smSession.cookieHeader);
    expect(smInactiveProbe.status).toBe(403);

    const smEmailSortProbe = await request(app)
      .get('/api/v1/users?sort=email')
      .set('Cookie', smSession.cookieHeader);
    expect(smEmailSortProbe.status).toBe(403);

    // Sales Rep and Marketing Manager are denied
    const repSession = createSessionForUser(rep1);
    const repRes = await request(app)
      .get('/api/v1/users')
      .set('Cookie', repSession.cookieHeader);
    expect(repRes.status).toBe(403);

    const mmSession = createSessionForUser(mm);
    const mmRes = await request(app)
      .get('/api/v1/users')
      .set('Cookie', mmSession.cookieHeader);
    expect(mmRes.status).toBe(403);
  });

  it('allows Admin to create users with strict validation, rejects duplicates/unexpected fields/non-admins, and hashes passwords', async () => {
    const admin = await createTestUser({
      name: 'Admin User',
      email: 'admin@marketpulse.local',
      role: USER_ROLES.ADMIN,
    });
    const sm = await createTestUser({
      name: 'Sales Manager',
      email: 'sm@marketpulse.local',
      role: USER_ROLES.SALES_MANAGER,
    });

    const adminSession = createSessionForUser(admin);

    // Valid creation
    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        name: 'New Sales Rep',
        email: '  NewRep@MarketPulse.local ',
        password: 'ValidNewPassword#2026!',
        role: USER_ROLES.SALES_REP,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.user.email).toBe('newrep@marketpulse.local');
    expect(createRes.body.data.user.role).toBe(USER_ROLES.SALES_REP);
    expect(createRes.body.data.user.isActive).toBe(true);
    expect(createRes.body.data.user.passwordHash).toBeUndefined();

    // Newly created user can log in
    const newRepSession = await loginAs('newrep@marketpulse.local', 'ValidNewPassword#2026!');
    expect(newRepSession.accessToken).toBeTruthy();

    // Duplicate email rejected (409)
    const dupRes = await request(app)
      .post('/api/v1/users')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        name: 'Duplicate',
        email: 'newrep@marketpulse.local',
        password: 'ValidNewPassword#2026!',
        role: USER_ROLES.SALES_REP,
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_RESOURCE');

    // Unexpected protected fields rejected (400)
    const unexpectedRes = await request(app)
      .post('/api/v1/users')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        name: 'Sneaky User',
        email: 'sneaky@marketpulse.local',
        password: 'ValidNewPassword#2026!',
        role: USER_ROLES.SALES_REP,
        passwordHash: 'tampered',
        lastLoginAt: new Date().toISOString(),
      });
    expect(unexpectedRes.status).toBe(400);
    expect(unexpectedRes.body.error.code).toBe('VALIDATION_ERROR');

    // Invalid role rejected (400)
    const invalidRoleRes = await request(app)
      .post('/api/v1/users')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        name: 'Invalid Role User',
        email: 'invalidrole@marketpulse.local',
        password: 'ValidNewPassword#2026!',
        role: 'superadmin',
      });
    expect(invalidRoleRes.status).toBe(400);

    // Non-admin denied (403)
    const smSession = createSessionForUser(sm);
    const nonAdminRes = await request(app)
      .post('/api/v1/users')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', smSession.cookieHeader)
      .set('X-CSRF-Token', smSession.csrfToken)
      .send({
        name: 'Blocked User',
        email: 'blocked@marketpulse.local',
        password: 'ValidNewPassword#2026!',
        role: USER_ROLES.SALES_REP,
      });
    expect(nonAdminRes.status).toBe(403);
  });

  it('updates role and deactivates user on PATCH /api/v1/users/:id, invalidating existing sessions', async () => {
    const admin = await createTestUser({
      name: 'Admin User',
      email: 'admin@marketpulse.local',
      role: USER_ROLES.ADMIN,
    });
    const rep = await createTestUser({
      name: 'Target Rep',
      email: 'rep@marketpulse.local',
      role: USER_ROLES.SALES_REP,
    });

    const adminSession = createSessionForUser(admin);
    const repSession = await loginAs('rep@marketpulse.local');

    // Malformed ObjectId -> 400
    const badIdRes = await request(app)
      .patch('/api/v1/users/not-an-object-id')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({ role: USER_ROLES.SALES_MANAGER });
    expect(badIdRes.status).toBe(400);
    expect(badIdRes.body.error.code).toBe('INVALID_ID');

    // Unexpected field -> 400
    const unexpectedRes = await request(app)
      .patch(`/api/v1/users/${rep._id}`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({ role: USER_ROLES.SALES_MANAGER, passwordHash: 'hacked' });
    expect(unexpectedRes.status).toBe(400);

    // Non-Admin denied -> 403
    const nonAdminPatch = await request(app)
      .patch(`/api/v1/users/${admin._id}`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', repSession.cookieHeader)
      .set('X-CSRF-Token', repSession.csrfToken)
      .send({ role: USER_ROLES.SALES_REP });
    expect(nonAdminPatch.status).toBe(403);

    // Promote rep -> sales_manager
    const promoteRes = await request(app)
      .patch(`/api/v1/users/${rep._id}`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({ role: USER_ROLES.SALES_MANAGER });
    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.data.user.role).toBe(USER_ROLES.SALES_MANAGER);
    expect(promoteRes.body.data.user.passwordHash).toBeUndefined();

    // Deactivate user -> revokes refresh tokens & blocks existing access token
    const deactivateRes = await request(app)
      .patch(`/api/v1/users/${rep._id}`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.user.isActive).toBe(false);

    // Existing access token rejected
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', repSession.cookieHeader);
    expect(meRes.status).toBe(401);

    // Existing refresh token revoked in DB and rejected on /refresh
    const storedTokens = await RefreshToken.find({ user: rep._id });
    expect(storedTokens.length).toBeGreaterThan(0);
    expect(storedTokens.every((t) => t.isRevoked === true)).toBe(true);
    expect(
      storedTokens.every(
        (t) => t.revokedReason === REFRESH_TOKEN_REVOCATION_REASONS.ACCOUNT_DEACTIVATED
      )
    ).toBe(true);

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [
        `mp_refresh_token=${repSession.refreshToken}`,
        `mp_csrf=${repSession.csrfToken}`,
      ])
      .set('X-CSRF-Token', repSession.csrfToken);
    expect(refreshRes.status).toBe(401);

    // Inactive user cannot log in
    const csrfRes = await request(app)
      .get('/api/v1/auth/csrf-token')
      .set('Origin', CRM_ORIGIN);
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', [`mp_csrf=${csrfRes.body.data.csrfToken}`])
      .set('X-CSRF-Token', csrfRes.body.data.csrfToken)
      .send({ email: 'rep@marketpulse.local', password: 'StrongPassword#2026!' });
    expect(loginRes.status).toBe(403);
    expect(loginRes.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('prevents deactivating or demoting the last active Admin, including under concurrent requests', async () => {
    const adminA = await createTestUser({
      name: 'Admin A',
      email: 'admina@marketpulse.local',
      role: USER_ROLES.ADMIN,
    });
    const adminASession = createSessionForUser(adminA);

    // Single active admin cannot be deactivated or demoted
    const deactivateLastRes = await request(app)
      .patch(`/api/v1/users/${adminA._id}`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminASession.cookieHeader)
      .set('X-CSRF-Token', adminASession.csrfToken)
      .send({ isActive: false });
    expect(deactivateLastRes.status).toBe(409);
    expect(deactivateLastRes.body.error.code).toBe('LAST_ADMIN_PROTECTED');

    const demoteLastRes = await request(app)
      .patch(`/api/v1/users/${adminA._id}`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminASession.cookieHeader)
      .set('X-CSRF-Token', adminASession.csrfToken)
      .send({ role: USER_ROLES.SALES_MANAGER });
    expect(demoteLastRes.status).toBe(409);
    expect(demoteLastRes.body.error.code).toBe('LAST_ADMIN_PROTECTED');

    // Add a second active Admin B
    const adminB = await createTestUser({
      name: 'Admin B',
      email: 'adminb@marketpulse.local',
      role: USER_ROLES.ADMIN,
    });

    // Concurrent attempts to deactivate Admin A and demote Admin B simultaneously
    const [resA, resB] = await Promise.all([
      request(app)
        .patch(`/api/v1/users/${adminA._id}`)
        .set('Origin', CRM_ORIGIN)
        .set('Cookie', adminASession.cookieHeader)
        .set('X-CSRF-Token', adminASession.csrfToken)
        .send({ isActive: false }),
      request(app)
        .patch(`/api/v1/users/${adminB._id}`)
        .set('Origin', CRM_ORIGIN)
        .set('Cookie', adminASession.cookieHeader)
        .set('X-CSRF-Token', adminASession.csrfToken)
        .send({ role: USER_ROLES.SALES_REP }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const remainingActiveAdmins = await User.countDocuments({
      role: USER_ROLES.ADMIN,
      isActive: true,
    });
    expect(remainingActiveAdmins).toBe(1);
  });
});
