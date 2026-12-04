import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { Company } from '../../src/modules/companies/company.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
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
  JWT_ACCESS_SECRET: 'companies_integration_jwt_secret_min_32_chars',
  CSRF_SECRET: 'companies_integration_csrf_secret_min_32_chars',
  CORS_ORIGINS: 'http://localhost:5173',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
});

const ORIGIN = 'http://localhost:5173';

function extractCookieMap(setCookieHeaders) {
  const cookies = new Map();
  for (const header of setCookieHeaders || []) {
    const [nameValue] = header.split(';');
    const eqIndex = nameValue.indexOf('=');
    if (eqIndex > 0) {
      cookies.set(nameValue.slice(0, eqIndex).trim(), nameValue.slice(eqIndex + 1).trim());
    }
  }
  return cookies;
}

async function authSessionForUser(app, userDoc) {
  const csrfRes = await request(app).get('/api/v1/auth/csrf-token').set('Origin', ORIGIN);
  const csrfCookies = extractCookieMap(csrfRes.headers['set-cookie']);
  const csrfToken = csrfCookies.get('mp_csrf');
  const accessToken = signAccessToken(
    { sub: String(userDoc._id), role: userDoc.role },
    { secret: testConfig.jwtAccessSecret, expiresInSeconds: testConfig.jwtAccessExpiresInSeconds }
  );

  return {
    id: String(userDoc._id),
    cookieHeader: `mp_access_token=${accessToken}; mp_csrf=${csrfToken}`,
    csrfToken,
  };
}

describe('Companies API (HTTP + MongoDB integration)', () => {
  let app;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Company.syncIndexes();
    app = createApp({ config: testConfig });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([User.deleteMany({}), Company.deleteMany({})]);
  });

  async function seedActors() {
    const passwordHash = '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234';
    const [admin, manager, repA, repB, mkt] = await User.create([
      { name: 'Admin User', email: 'admin@mp.local', passwordHash, role: USER_ROLES.ADMIN },
      { name: 'Sales Mgr', email: 'mgr@mp.local', passwordHash, role: USER_ROLES.SALES_MANAGER },
      { name: 'Rep Alice', email: 'repa@mp.local', passwordHash, role: USER_ROLES.SALES_REP },
      { name: 'Rep Bob', email: 'repb@mp.local', passwordHash, role: USER_ROLES.SALES_REP },
      {
        name: 'Marketing Mgr',
        email: 'mkt@mp.local',
        passwordHash,
        role: USER_ROLES.MARKETING_MANAGER,
      },
    ]);

    return {
      admin: await authSessionForUser(app, admin),
      manager: await authSessionForUser(app, manager),
      repA: await authSessionForUser(app, repA),
      repB: await authSessionForUser(app, repB),
      mkt: await authSessionForUser(app, mkt),
    };
  }

  it('enforces create, duplicate domain, sparse domain, and mass-assignment protection', async () => {
    const s = await seedActors();

    // Rep A creates a company (auto-owned by Rep A)
    const createRes = await request(app)
      .post('/api/v1/companies')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        name: 'Aura Jewels Pvt Ltd',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'medium',
        domain: 'AuraJewels.com',
        website: 'https://aurajewels.com',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.company.domain).toBe('aurajewels.com');
    expect(String(createRes.body.data.company.owner)).toBe(s.repA.id);

    // Duplicate domain -> 409
    const dupRes = await request(app)
      .post('/api/v1/companies')
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({
        name: 'Duplicate Domain Co',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'small',
        domain: 'aurajewels.com',
      });

    expect(dupRes.status).toBe(409);

    // Multiple companies without domain allowed (sparse unique index)
    const noDomain1 = await request(app)
      .post('/api/v1/companies')
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({
        name: 'No Domain One',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
      });
    const noDomain2 = await request(app)
      .post('/api/v1/companies')
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({
        name: 'No Domain Two',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
      });

    expect(noDomain1.status).toBe(201);
    expect(noDomain2.status).toBe(201);

    // Mass-assignment of system fields rejected -> 400
    const massAssignRes = await request(app)
      .post('/api/v1/companies')
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({
        name: 'Hacked Intent Co',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
        intentScore: 99,
      });

    expect(massAssignRes.status).toBe(400);
  });

  it('enforces RBAC, ownership scoping, owner reassignment, and soft archival', async () => {
    const s = await seedActors();

    const coA = await Company.create({
      name: 'Alpha Gems',
      industry: 'Jewellery',
      country: 'India',
      companySize: 'medium',
      owner: s.repA.id,
      intentScore: 80,
      intentLevel: 'high',
    });

    const coB = await Company.create({
      name: 'Beta Mfg',
      industry: 'Manufacturing',
      country: 'Germany',
      companySize: 'large',
      owner: s.repB.id,
      intentScore: 30,
      intentLevel: 'low',
    });

    // Rep A sees only Co A
    const repAList = await request(app)
      .get('/api/v1/companies')
      .set('Cookie', s.repA.cookieHeader);
    expect(repAList.status).toBe(200);
    expect(repAList.body.data.companies).toHaveLength(1);
    expect(repAList.body.data.companies[0].name).toBe('Alpha Gems');

    // Rep A cross-owner read -> 404
    const repAReadB = await request(app)
      .get(`/api/v1/companies/${coB._id}`)
      .set('Cookie', s.repA.cookieHeader);
    expect(repAReadB.status).toBe(404);

    // Rep A cannot escalate owner on create -> 403
    const repAEscalate = await request(app)
      .post('/api/v1/companies')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        name: 'Escalated Co',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
        owner: s.repB.id,
      });
    expect(repAEscalate.status).toBe(403);

    // Rep A cannot reassign owner on owned company -> 403
    const repAReassign = await request(app)
      .patch(`/api/v1/companies/${coA._id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({ owner: s.repB.id });
    expect(repAReassign.status).toBe(403);

    // Rep A cannot archive -> 403
    const repAArchive = await request(app)
      .delete(`/api/v1/companies/${coA._id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken);
    expect(repAArchive.status).toBe(403);

    // Marketing Manager can read all, cannot create/update/archive -> 403
    const mktList = await request(app)
      .get('/api/v1/companies')
      .set('Cookie', s.mkt.cookieHeader);
    expect(mktList.status).toBe(200);
    expect(mktList.body.data.companies).toHaveLength(2);

    const mktCreate = await request(app)
      .post('/api/v1/companies')
      .set('Origin', ORIGIN)
      .set('Cookie', s.mkt.cookieHeader)
      .set('X-CSRF-Token', s.mkt.csrfToken)
      .send({
        name: 'Mkt Co',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
      });
    expect(mktCreate.status).toBe(403);

    // Sales Manager reassigns Co A owner to Rep B -> 200
    const mgrReassign = await request(app)
      .patch(`/api/v1/companies/${coA._id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({ owner: s.repB.id });
    expect(mgrReassign.status).toBe(200);
    expect(String(mgrReassign.body.data.company.owner)).toBe(s.repB.id);

    // Admin soft-archives Co B -> excluded from normal lists
    const adminArchive = await request(app)
      .delete(`/api/v1/companies/${coB._id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.admin.cookieHeader)
      .set('X-CSRF-Token', s.admin.csrfToken);
    expect(adminArchive.status).toBe(200);
    expect(adminArchive.body.data.company.isArchived).toBe(true);

    const activeList = await request(app)
      .get('/api/v1/companies')
      .set('Cookie', s.admin.cookieHeader);
    expect(activeList.body.data.companies).toHaveLength(1);
    expect(activeList.body.data.companies[0].name).toBe('Alpha Gems');
  });

  it('supports search, filters, sorting, pagination, and rejects invalid IDs/queries', async () => {
    const s = await seedActors();

    await Company.create([
      {
        name: 'Zeta Diamonds',
        domain: 'zetadiamonds.com',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'large',
        status: 'customer',
        owner: s.repA.id,
        intentScore: 85,
        intentLevel: 'high',
      },
      {
        name: 'Aura Jewels',
        domain: 'aurajewels.com',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'medium',
        status: 'prospect',
        owner: s.repA.id,
        intentScore: 45,
        intentLevel: 'medium',
      },
      {
        name: 'Crest Steel',
        domain: 'creststeel.de',
        industry: 'Manufacturing',
        country: 'Germany',
        companySize: 'enterprise',
        status: 'inactive',
        owner: s.repA.id,
        intentScore: 10,
        intentLevel: 'low',
      },
    ]);

    const filteredRes = await request(app)
      .get('/api/v1/companies?industry=Jewellery&minIntent=50&sort=-intentScore&page=1&limit=10')
      .set('Cookie', s.manager.cookieHeader);

    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data.companies).toHaveLength(1);
    expect(filteredRes.body.data.companies[0].name).toBe('Zeta Diamonds');

    const searchRes = await request(app)
      .get('/api/v1/companies?search=creststeel')
      .set('Cookie', s.manager.cookieHeader);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.companies).toHaveLength(1);
    expect(searchRes.body.data.companies[0].name).toBe('Crest Steel');

    const badIdRes = await request(app)
      .get('/api/v1/companies/not-an-objectid')
      .set('Cookie', s.manager.cookieHeader);
    expect(badIdRes.status).toBe(400);

    const badQueryRes = await request(app)
      .get('/api/v1/companies?unexpectedParam=1')
      .set('Cookie', s.manager.cookieHeader);
    expect(badQueryRes.status).toBe(400);
  });
});
