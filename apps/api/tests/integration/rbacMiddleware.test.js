import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../src/config/env.js';
import { createAuthenticateMiddleware } from '../../src/middleware/authenticate.js';
import { requirePermission, requireRole } from '../../src/middleware/authorize.js';
import { createErrorHandler } from '../../src/middleware/errorHandler.js';
import {
  assertCompanyAccess,
  assertContactAccess,
} from '../../src/modules/auth/authorization.policy.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { hashPassword } from '../../src/modules/auth/password.utils.js';
import { PERMISSIONS } from '../../src/modules/auth/permissions.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import { validateObjectIdParam } from '../../src/shared/objectId.js';
import { sendSuccess } from '../../src/shared/response.js';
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
  JWT_ACCESS_SECRET: 'rbac_integration_test_jwt_secret_min_32_chars',
  CSRF_SECRET: 'rbac_integration_test_csrf_secret_min_32_chars',
});

function buildRbacTestApp(mockDataStore) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  const authenticate = createAuthenticateMiddleware({
    jwtAccessSecret: testConfig.jwtAccessSecret,
  });

  // Admin-only route
  app.post(
    '/api/v1/test-rbac/users',
    authenticate,
    requireRole(USER_ROLES.ADMIN),
    (req, res) => sendSuccess(res, 201, { actorRole: req.user.role })
  );

  // Admin + Sales Manager route
  app.get(
    '/api/v1/test-rbac/sales-reps',
    authenticate,
    requirePermission(PERMISSIONS.USERS_LIST_SALES_REPS),
    (req, res) => sendSuccess(res, 200, { actorRole: req.user.role })
  );

  // Admin + Marketing Manager route
  app.post(
    '/api/v1/test-rbac/campaigns',
    authenticate,
    requirePermission(PERMISSIONS.CAMPAIGNS_MANAGE),
    (req, res) => sendSuccess(res, 201, { actorRole: req.user.role })
  );

  // Company read with ownership + anti-enumeration 404
  app.get(
    '/api/v1/test-rbac/companies/:id',
    authenticate,
    requirePermission(PERMISSIONS.COMPANIES_READ),
    validateObjectIdParam('id'),
    (req, res) => {
      const company = mockDataStore.companies.get(req.params.id) || null;
      assertCompanyAccess(req.user, company, { action: 'read', notFoundOnDeny: true });
      return sendSuccess(res, 200, { company });
    }
  );

  // Contact read with company-boundary check
  app.get(
    '/api/v1/test-rbac/companies/:companyId/contacts/:contactId',
    authenticate,
    requirePermission(PERMISSIONS.CONTACTS_READ),
    validateObjectIdParam('companyId'),
    validateObjectIdParam('contactId'),
    (req, res) => {
      const company = mockDataStore.companies.get(req.params.companyId) || null;
      const contact = mockDataStore.contacts.get(req.params.contactId) || null;
      assertContactAccess(req.user, contact, company, { action: 'read', notFoundOnDeny: true });
      return sendSuccess(res, 200, { contact });
    }
  );

  app.use(createErrorHandler({ isProduction: false }));
  return app;
}

describe('RBAC & resource authorization (HTTP + MongoDB integration)', () => {
  const store = {
    companies: new Map(),
    contacts: new Map(),
  };
  const app = buildRbacTestApp(store);

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await User.syncIndexes();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await User.deleteMany({});
    store.companies.clear();
    store.contacts.clear();
  });

  afterAll(async () => {
    assertIsolatedTestDb();
    await User.deleteMany({});
    await disconnectTestDb();
  });

  async function createUserWithCookie(role, email, isActive = true) {
    const passwordHash = await hashPassword('RbacTestPass#2026!');
    const user = await User.create({
      name: `${role} User`,
      email,
      passwordHash,
      role,
      isActive,
    });

    const token = signAccessToken(
      { sub: String(user._id), role: user.role },
      { secret: testConfig.jwtAccessSecret }
    );

    return { user, cookie: `mp_access_token=${token}` };
  }

  it('enforces 401 on missing authentication or inactive user before RBAC checks', async () => {
    const unauth = await request(app).post('/api/v1/test-rbac/users').send({});
    expect(unauth.status).toBe(401);

    const inactive = await createUserWithCookie(
      USER_ROLES.ADMIN,
      'inactive.admin@marketpulse.local',
      false
    );
    const inactiveRes = await request(app)
      .post('/api/v1/test-rbac/users')
      .set('Cookie', [inactive.cookie])
      .send({});
    expect(inactiveRes.status).toBe(401);
  });

  it('enforces role permissions across all 4 roles and blocks role-escalation attempts', async () => {
    const admin = await createUserWithCookie(USER_ROLES.ADMIN, 'admin@marketpulse.local');
    const mgr = await createUserWithCookie(USER_ROLES.SALES_MANAGER, 'mgr@marketpulse.local');
    const rep = await createUserWithCookie(USER_ROLES.SALES_REP, 'rep@marketpulse.local');
    const mkt = await createUserWithCookie(USER_ROLES.MARKETING_MANAGER, 'mkt@marketpulse.local');

    // Admin-only endpoint
    expect(
      (await request(app).post('/api/v1/test-rbac/users').set('Cookie', [admin.cookie])).status
    ).toBe(201);
    expect(
      (await request(app).post('/api/v1/test-rbac/users').set('Cookie', [mgr.cookie])).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/test-rbac/users')
          .set('Cookie', [rep.cookie])
          .set('X-User-Role', 'admin')
          .send({ role: 'admin' })
      ).status
    ).toBe(403);
    expect(
      (await request(app).post('/api/v1/test-rbac/users').set('Cookie', [mkt.cookie])).status
    ).toBe(403);

    // Sales reps listing (Admin + Sales Manager)
    expect(
      (await request(app).get('/api/v1/test-rbac/sales-reps').set('Cookie', [admin.cookie])).status
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/test-rbac/sales-reps').set('Cookie', [mgr.cookie])).status
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/test-rbac/sales-reps').set('Cookie', [rep.cookie])).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/test-rbac/sales-reps').set('Cookie', [mkt.cookie])).status
    ).toBe(403);

    // Campaign management (Admin + Marketing Manager)
    expect(
      (await request(app).post('/api/v1/test-rbac/campaigns').set('Cookie', [admin.cookie])).status
    ).toBe(201);
    expect(
      (await request(app).post('/api/v1/test-rbac/campaigns').set('Cookie', [mkt.cookie])).status
    ).toBe(201);
    expect(
      (await request(app).post('/api/v1/test-rbac/campaigns').set('Cookie', [mgr.cookie])).status
    ).toBe(403);
    expect(
      (await request(app).post('/api/v1/test-rbac/campaigns').set('Cookie', [rep.cookie])).status
    ).toBe(403);
  });

  it('prevents cross-user and cross-company IDOR and validates ObjectId parameters', async () => {
    const repA = await createUserWithCookie(USER_ROLES.SALES_REP, 'repa@marketpulse.local');
    const repB = await createUserWithCookie(USER_ROLES.SALES_REP, 'repb@marketpulse.local');
    const mgr = await createUserWithCookie(USER_ROLES.SALES_MANAGER, 'mgr@marketpulse.local');

    const companyAId = new mongoose.Types.ObjectId().toString();
    const companyBId = new mongoose.Types.ObjectId().toString();
    const contactBId = new mongoose.Types.ObjectId().toString();

    store.companies.set(companyAId, { _id: companyAId, owner: String(repA.user._id) });
    store.companies.set(companyBId, { _id: companyBId, owner: String(repB.user._id) });
    store.contacts.set(contactBId, { _id: contactBId, company: companyBId });

    // Invalid ObjectId -> 400 INVALID_ID
    const invalidIdRes = await request(app)
      .get('/api/v1/test-rbac/companies/not-a-valid-id')
      .set('Cookie', [repA.cookie]);
    expect(invalidIdRes.status).toBe(400);
    expect(invalidIdRes.body.error.code).toBe('INVALID_ID');

    // Missing resource -> 404
    const missingId = new mongoose.Types.ObjectId().toString();
    const missingRes = await request(app)
      .get(`/api/v1/test-rbac/companies/${missingId}`)
      .set('Cookie', [mgr.cookie]);
    expect(missingRes.status).toBe(404);

    // Rep A can access Company A, receives 404 on Company B (anti-enumeration)
    expect(
      (
        await request(app)
          .get(`/api/v1/test-rbac/companies/${companyAId}`)
          .set('Cookie', [repA.cookie])
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/test-rbac/companies/${companyBId}`)
          .set('Cookie', [repA.cookie])
      ).status
    ).toBe(404);

    // Cross-company contact IDOR (Contact B requested under Company A) -> 404 even for Manager
    const crossCompanyRes = await request(app)
      .get(`/api/v1/test-rbac/companies/${companyAId}/contacts/${contactBId}`)
      .set('Cookie', [mgr.cookie]);
    expect(crossCompanyRes.status).toBe(404);
  });
});
