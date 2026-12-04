import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { Company } from '../../src/modules/companies/company.model.js';
import { Contact } from '../../src/modules/contacts/contact.model.js';
import { LEAD_SOURCES, Lead } from '../../src/modules/leads/lead.model.js';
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
  JWT_ACCESS_SECRET: 'lead_link_company_jwt_secret_min_32_chars',
  CSRF_SECRET: 'lead_link_company_csrf_secret_min_32_chars',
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

describe('Leads Link/Verify Company API (HTTP + MongoDB rs0 integration)', () => {
  let app;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Promise.all([Company.syncIndexes(), Contact.syncIndexes(), Lead.syncIndexes()]);
    app = createApp({ config: testConfig });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([
      User.deleteMany({}),
      Company.deleteMany({}),
      Contact.deleteMany({}),
      Lead.deleteMany({}),
    ]);
  });

  async function seedData() {
    const passwordHash = '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234';
    const [manager, repA, repB, mkt] = await User.create([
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
        name: 'Old Archived Co',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
        owner: repA._id,
        isArchived: true,
        archivedAt: new Date(),
      },
    ]);

    const [contactA, contactB] = await Contact.create([
      {
        company: coA._id,
        firstName: 'Priya',
        lastName: 'Shah',
        email: 'priya@aura.com',
        owner: repA._id,
      },
      {
        company: coB._id,
        firstName: 'Vikram',
        lastName: 'Mehta',
        email: 'vikram@kiran.com',
        owner: repB._id,
      },
    ]);

    const unverifiedForRepA = await Lead.create({
      title: 'Inbound ERP Enquiry',
      company: null,
      isVerifiedCompany: false,
      enquiryCompanyName: 'Aura Jewels Co',
      assignedTo: repA._id,
      source: LEAD_SOURCES.ERP_ENQUIRY,
    });

    const verifiedWithContactB = await Lead.create({
      title: 'Re-linkable Lead',
      company: coB._id,
      contact: contactB._id,
      isVerifiedCompany: true,
      assignedTo: manager._id,
      source: LEAD_SOURCES.MANUAL,
    });

    return {
      manager: await authSessionForUser(app, manager),
      repA: await authSessionForUser(app, repA),
      repB: await authSessionForUser(app, repB),
      mkt: await authSessionForUser(app, mkt),
      coAId: String(coA._id),
      coBId: String(coB._id),
      archivedCoId: String(archivedCo._id),
      contactAId: String(contactA._id),
      contactBId: String(contactB._id),
      unverifiedLeadId: String(unverifiedForRepA._id),
      relinkLeadId: String(verifiedWithContactB._id),
    };
  }

  it('links & verifies an unverified lead, preserves enquiryCompanyName, and clears incompatible contact', async () => {
    const s = await seedData();

    const linkRes = await request(app)
      .patch(`/api/v1/leads/${s.unverifiedLeadId}/link-company`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        company: s.coAId,
        contact: s.contactAId,
      });

    expect(linkRes.status).toBe(200);
    expect(linkRes.body.data.lead.isVerifiedCompany).toBe(true);
    expect(String(linkRes.body.data.lead.company)).toBe(s.coAId);
    expect(String(linkRes.body.data.lead.contact)).toBe(s.contactAId);
    expect(linkRes.body.data.lead.enquiryCompanyName).toBe('Aura Jewels Co');

    // Linking to another company without specifying contact clears incompatible Contact B
    const relinkRes = await request(app)
      .patch(`/api/v1/leads/${s.relinkLeadId}/link-company`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({
        company: s.coAId,
      });

    expect(relinkRes.status).toBe(200);
    expect(String(relinkRes.body.data.lead.company)).toBe(s.coAId);
    expect(relinkRes.body.data.lead.contact).toBeNull();
  });

  it('rejects invalid IDs, archived companies, contact mismatches, unauthorized roles, and cross-owner access', async () => {
    const s = await seedData();

    // Invalid Company ID -> 400
    const badIdRes = await request(app)
      .patch(`/api/v1/leads/${s.unverifiedLeadId}/link-company`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({ company: 'bad-id' });
    expect(badIdRes.status).toBe(400);

    // Archived Company -> 404
    const archivedRes = await request(app)
      .patch(`/api/v1/leads/${s.unverifiedLeadId}/link-company`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({ company: s.archivedCoId });
    expect(archivedRes.status).toBe(404);

    // Contact mismatch -> 400
    const mismatchRes = await request(app)
      .patch(`/api/v1/leads/${s.unverifiedLeadId}/link-company`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.manager.cookieHeader)
      .set('X-CSRF-Token', s.manager.csrfToken)
      .send({ company: s.coAId, contact: s.contactBId });
    expect(mismatchRes.status).toBe(400);

    // Marketing Manager -> 403
    const mktRes = await request(app)
      .patch(`/api/v1/leads/${s.unverifiedLeadId}/link-company`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.mkt.cookieHeader)
      .set('X-CSRF-Token', s.mkt.csrfToken)
      .send({ company: s.coAId });
    expect(mktRes.status).toBe(403);

    // Rep A cannot link their lead to Company B (owned by Rep B) -> 403
    const crossOwnerCompanyRes = await request(app)
      .patch(`/api/v1/leads/${s.unverifiedLeadId}/link-company`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({ company: s.coBId });
    expect(crossOwnerCompanyRes.status).toBe(403);

    // Rep B cannot access Rep A's unverified lead -> 404
    const crossOwnerLeadRes = await request(app)
      .patch(`/api/v1/leads/${s.unverifiedLeadId}/link-company`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repB.cookieHeader)
      .set('X-CSRF-Token', s.repB.csrfToken)
      .send({ company: s.coBId });
    expect(crossOwnerLeadRes.status).toBe(404);
  });
});
