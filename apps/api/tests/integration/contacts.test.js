import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { Company } from '../../src/modules/companies/company.model.js';
import { Contact } from '../../src/modules/contacts/contact.model.js';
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
  JWT_ACCESS_SECRET: 'contacts_integration_jwt_secret_min_32_chars',
  CSRF_SECRET: 'contacts_integration_csrf_secret_min_32_chars',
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

describe('Contacts API (HTTP + MongoDB rs0 integration)', () => {
  let app;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Promise.all([Company.syncIndexes(), Contact.syncIndexes()]);
    app = createApp({ config: testConfig });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([User.deleteMany({}), Company.deleteMany({}), Contact.deleteMany({})]);
  });

  async function seedActorsAndCompanies() {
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

    const [coA, coB, archivedCo] = await Company.create([
      {
        name: 'Aura Jewels',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'medium',
        owner: repA._id,
      },
      {
        name: 'Kiran Diamonds',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'large',
        owner: repB._id,
      },
      {
        name: 'Archived Co',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
        owner: repA._id,
        isArchived: true,
        archivedAt: new Date(),
      },
    ]);

    return {
      admin: await authSessionForUser(app, admin),
      manager: await authSessionForUser(app, manager),
      repA: await authSessionForUser(app, repA),
      repB: await authSessionForUser(app, repB),
      mkt: await authSessionForUser(app, mkt),
      coAId: String(coA._id),
      coBId: String(coB._id),
      archivedCoId: String(archivedCo._id),
    };
  }

  it('enforces email uniqueness per company, allows same email across companies, and blocks archived company', async () => {
    const s = await seedActorsAndCompanies();

    const create1 = await request(app)
      .post('/api/v1/contacts')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        company: s.coAId,
        firstName: 'Priya',
        lastName: 'Shah',
        email: 'PRIYA@shared.com',
        jobTitle: 'VP Ops',
      });
    expect(create1.status).toBe(201);
    expect(create1.body.data.contact.email).toBe('priya@shared.com');

    // Duplicate email within same company -> 409
    const dupSameCo = await request(app)
      .post('/api/v1/contacts')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        company: s.coAId,
        firstName: 'Priya',
        lastName: 'Two',
        email: 'priya@shared.com',
      });
    expect(dupSameCo.status).toBe(409);

    // Same email on different company -> 201
    const sameEmailDiffCo = await request(app)
      .post('/api/v1/contacts')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repB.cookieHeader)
      .set('X-CSRF-Token', s.repB.csrfToken)
      .send({
        company: s.coBId,
        firstName: 'Priya',
        lastName: 'Shah',
        email: 'priya@shared.com',
      });
    expect(sameEmailDiffCo.status).toBe(201);

    // Archived company -> 422
    const archivedCoContact = await request(app)
      .post('/api/v1/contacts')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        company: s.archivedCoId,
        firstName: 'Nope',
        lastName: 'User',
        email: 'nope@archived.com',
      });
    expect(archivedCoContact.status).toBe(422);
  });

  it('enforces RBAC, ownership boundaries, and Marketing Manager write denial', async () => {
    const s = await seedActorsAndCompanies();

    const contactB = await Contact.create({
      company: s.coBId,
      firstName: 'Bob',
      lastName: 'Contact',
      email: 'bob@kiran.com',
      owner: s.repB.id,
    });

    // Rep A cannot create contact on Company B -> 404 (notFoundOnDeny)
    const repACreateOnB = await request(app)
      .post('/api/v1/contacts')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        company: s.coBId,
        firstName: 'Hack',
        lastName: 'Attempt',
        email: 'hack@kiran.com',
      });
    expect(repACreateOnB.status).toBe(404);

    // Rep A cannot update Contact B -> 404
    const repAUpdateB = await request(app)
      .patch(`/api/v1/contacts/${contactB._id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({ jobTitle: 'CEO' });
    expect(repAUpdateB.status).toBe(404);

    // Marketing Manager can read, cannot write -> 403
    const mktList = await request(app)
      .get('/api/v1/contacts')
      .set('Cookie', s.mkt.cookieHeader);
    expect(mktList.status).toBe(200);
    expect(mktList.body.data.contacts).toHaveLength(1);

    const mktCreate = await request(app)
      .post('/api/v1/contacts')
      .set('Origin', ORIGIN)
      .set('Cookie', s.mkt.cookieHeader)
      .set('X-CSRF-Token', s.mkt.csrfToken)
      .send({
        company: s.coAId,
        firstName: 'Mkt',
        lastName: 'Write',
        email: 'mktwrite@aura.com',
      });
    expect(mktCreate.status).toBe(403);
  });

  it('atomically enforces single primary contact per company, supports search/filter, and soft-archives', async () => {
    const s = await seedActorsAndCompanies();

    const c1 = await Contact.create({
      company: s.coAId,
      firstName: 'Alice',
      lastName: 'One',
      email: 'alice@aura.com',
      jobTitle: 'Director',
      isPrimary: true,
      owner: s.repA.id,
    });

    const c2 = await Contact.create({
      company: s.coAId,
      firstName: 'Rohan',
      lastName: 'Two',
      email: 'rohan@aura.com',
      jobTitle: 'CFO',
      isPrimary: false,
      owner: s.repA.id,
    });

    // Set c2 as primary -> c1 becomes isPrimary: false atomically
    const setPrimaryRes = await request(app)
      .patch(`/api/v1/contacts/${c2._id}/primary`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken);

    expect(setPrimaryRes.status).toBe(200);
    expect(setPrimaryRes.body.data.contact.isPrimary).toBe(true);

    const refreshedC1 = await Contact.findById(c1._id);
    expect(refreshedC1.isPrimary).toBe(false);

    // Search by jobTitle / full name & filter by company
    const searchRes = await request(app)
      .get(`/api/v1/contacts?company=${s.coAId}&search=Rohan%20Two`)
      .set('Cookie', s.repA.cookieHeader);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.contacts).toHaveLength(1);
    expect(searchRes.body.data.contacts[0].email).toBe('rohan@aura.com');

    // Archive c2 -> excluded from normal list & isPrimary cleared
    const archiveRes = await request(app)
      .delete(`/api/v1/contacts/${c2._id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.contact.isArchived).toBe(true);
    expect(archiveRes.body.data.contact.isPrimary).toBe(false);

    const activeList = await request(app)
      .get(`/api/v1/contacts?company=${s.coAId}`)
      .set('Cookie', s.repA.cookieHeader);
    expect(activeList.body.data.contacts).toHaveLength(1);
    expect(activeList.body.data.contacts[0].email).toBe('alice@aura.com');
  });
});
