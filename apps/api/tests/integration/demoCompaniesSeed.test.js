import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { Activity } from '../../src/modules/activities/activity.model.js';
import { RefreshToken } from '../../src/modules/auth/refreshToken.model.js';
import { hashPassword } from '../../src/modules/auth/password.utils.js';
import { Company } from '../../src/modules/companies/company.model.js';
import {
  DEMO_COMPANY_PROFILES,
  ensureDemoCompanies,
  resetDemoCompanies,
} from '../../src/modules/companies/demoCompanies.seed.js';
import { Contact } from '../../src/modules/contacts/contact.model.js';
import { Lead } from '../../src/modules/leads/lead.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import { assertIsolatedTestDb, connectTestDb, disconnectTestDb } from '../setup/testDb.js';

const TEST_ENV = {
  NODE_ENV: 'test',
  PORT: '5000',
  MONGODB_TEST_URI: process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/marketpulse_test',
  JWT_ACCESS_SECRET: 'test-access-secret-at-least-32-chars-long-001',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
  CSRF_SECRET: 'test-csrf-secret-at-least-32-chars-long-0001',
  CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
};

const ERP_ORIGIN = 'http://localhost:5174';
const CRM_ORIGIN = 'http://localhost:5173';

async function loginAs(app, email, password) {
  const csrfRes = await request(app).get('/api/v1/auth/csrf-token').set('Origin', CRM_ORIGIN);
  const csrfToken = csrfRes.body.data.csrfToken;
  const cookies = csrfRes.headers['set-cookie'];

  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', CRM_ORIGIN)
    .set('Cookie', cookies)
    .set('X-CSRF-Token', csrfToken)
    .send({ email, password });

  expect(loginRes.status).toBe(200);
  const nextCookies = loginRes.headers['set-cookie'];
  return { cookies: nextCookies };
}

describe('Demo Companies Seed, Mapping, Activity Tracking & Intent Scoring', () => {
  let config;
  let app;
  let adminUser;
  let salesManager;

  beforeAll(async () => {
    config = loadEnvConfig(TEST_ENV);
    await connectTestDb(config.mongoUri);
    await Promise.all([
      User.init(),
      RefreshToken.init(),
      Company.init(),
      Contact.init(),
      Lead.init(),
      Activity.init(),
    ]);
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([
      Activity.deleteMany({}),
      Lead.deleteMany({}),
      Contact.deleteMany({}),
      Company.deleteMany({}),
      RefreshToken.deleteMany({}),
      User.deleteMany({}),
    ]);

    app = createApp({ config });

    const pwHash = await hashPassword('StrongPass!123');
    [adminUser, salesManager] = await User.create([
      { name: 'Admin User', email: 'admin@mp.local', passwordHash: pwHash, role: USER_ROLES.ADMIN },
      {
        name: 'Sales Manager',
        email: 'mgr@mp.local',
        passwordHash: pwHash,
        role: USER_ROLES.SALES_MANAGER,
      },
    ]);
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('initializes 10 distinct demo companies idempotently and preserves pre-existing Nexus (nothing.com)', async () => {
    // Pre-existing CRM company Nexus (nothing.com) with isDemoAccount: false and unrelated Annova
    const preExistingNexus = await Company.create({
      name: 'Nexus',
      domain: 'nothing.com',
      industry: 'Technology',
      country: 'India',
      companySize: 'medium',
      owner: adminUser._id,
      isDemoAccount: false,
    });

    const unrelatedCompany = await Company.create({
      name: 'Annova',
      industry: 'Retail',
      country: 'India',
      companySize: 'small',
      owner: salesManager._id,
      isDemoAccount: false,
    });

    const firstRun = await ensureDemoCompanies();
    expect(firstRun.created).toBe(9);
    expect(firstRun.updated).toBe(1);
    expect(firstRun.unchanged).toBe(0);
    expect(firstRun.totalDemoCompanies).toBe(10);

    // Pre-existing Nexus ID, owner, and profile are preserved, with isDemoAccount set to true
    const refreshedNexus = await Company.findById(preExistingNexus._id).lean();
    expect(refreshedNexus.isDemoAccount).toBe(true);
    expect(String(refreshedNexus.owner)).toBe(String(adminUser._id));
    expect(refreshedNexus.country).toBe('India');

    // Repeated run creates 0 duplicates
    const secondRun = await ensureDemoCompanies();
    expect(secondRun.created).toBe(0);
    expect(secondRun.updated).toBe(0);
    expect(secondRun.unchanged).toBe(10);
    expect(secondRun.totalDemoCompanies).toBe(10);

    // Unrelated company remains non-demo
    const refreshedUnrelated = await Company.findById(unrelatedCompany._id).lean();
    expect(refreshedUnrelated.isDemoAccount).toBe(false);

    // Public demo-companies endpoint returns all 10 demo companies (and not Annova)
    const demoRes = await request(app)
      .get('/api/v1/activities/demo-companies')
      .set('Origin', ERP_ORIGIN);
    expect(demoRes.status).toBe(200);
    expect(demoRes.body.data.companies).toHaveLength(10);
    expect(demoRes.body.data.companies.some((c) => c.name === 'Nexus')).toBe(true);
    expect(demoRes.body.data.companies.some((c) => c.name === 'Annova')).toBe(false);

    // Every configured profile has a distinct domain
    const domains = new Set(DEMO_COMPANY_PROFILES.map((p) => p.domain));
    expect(domains.size).toBe(10);
  });

  it('tracks all 6 activity types, updates timelines, recalculates 0-100 scores & levels, and isolates all 10 companies', async () => {
    await ensureDemoCompanies();

    const demoRes = await request(app)
      .get('/api/v1/activities/demo-companies')
      .set('Origin', ERP_ORIGIN);
    expect(demoRes.status).toBe(200);
    const companies = demoRes.body.data.companies;
    expect(companies).toHaveLength(10);

    const { cookies } = await loginAs(app, 'mgr@mp.local', 'StrongPass!123');

    for (let idx = 0; idx < companies.length; idx += 1) {
      const company = companies[idx];
      const ingestApp = createApp({ config });
      const visitorId = crypto.randomUUID();
      const session1 = crypto.randomUUID();
      const session2 = crypto.randomUUID();

      // 1. Homepage visit (+5 -> 5, low)
      const homeRes = await request(ingestApp)
        .post('/api/v1/activities/ingest')
        .set('Origin', ERP_ORIGIN)
        .send({
          visitorId,
          sessionId: session1,
          eventType: 'homepage_visit',
          idempotencyKey: `${visitorId}:${company.id}:${session1}:homepage_visit`,
          demoCompanyId: company.id,
          pageUrl: '/',
          metadata: { pageTitle: 'NexusERP — Home' },
        });
      expect(homeRes.status).toBe(201);
      expect(homeRes.body.data.intentScore).toBe(5);
      expect(homeRes.body.data.intentLevel).toBe('low');

      // 2. Product visit (+10 -> 15, low)
      const prodRes = await request(ingestApp)
        .post('/api/v1/activities/ingest')
        .set('Origin', ERP_ORIGIN)
        .send({
          visitorId,
          sessionId: session1,
          eventType: 'product_visit',
          idempotencyKey: `${visitorId}:${company.id}:${session1}:product_visit`,
          demoCompanyId: company.id,
          pageUrl: '/product',
          metadata: { pageTitle: 'NexusERP — Product Modules' },
        });
      expect(prodRes.status).toBe(201);
      expect(prodRes.body.data.intentScore).toBe(15);
      expect(prodRes.body.data.intentLevel).toBe('low');

      // 3. Pricing visit (+20 -> 35, low)
      const priceRes = await request(ingestApp)
        .post('/api/v1/activities/ingest')
        .set('Origin', ERP_ORIGIN)
        .send({
          visitorId,
          sessionId: session1,
          eventType: 'pricing_visit',
          idempotencyKey: `${visitorId}:${company.id}:${session1}:pricing_visit`,
          demoCompanyId: company.id,
          pageUrl: '/pricing',
          metadata: { pageTitle: 'NexusERP — Pricing' },
        });
      expect(priceRes.status).toBe(201);
      expect(priceRes.body.data.intentScore).toBe(35);
      expect(priceRes.body.data.intentLevel).toBe('low');

      // 4. Brochure download (+15 -> 50, medium)
      const brochRes = await request(ingestApp)
        .post('/api/v1/activities/ingest')
        .set('Origin', ERP_ORIGIN)
        .send({
          visitorId,
          sessionId: session1,
          eventType: 'brochure_download',
          idempotencyKey: crypto.randomUUID(),
          demoCompanyId: company.id,
          pageUrl: '/brochure',
          metadata: { brochureName: 'NexusERP Suite Overview', brochureVersion: '2026.1' },
        });
      expect(brochRes.status).toBe(201);
      expect(brochRes.body.data.intentScore).toBe(50);
      expect(brochRes.body.data.intentLevel).toBe('medium');

      // 5. Contact submission (+30 -> 80, high)
      const contactRes = await request(ingestApp)
        .post('/api/v1/activities/ingest')
        .set('Origin', ERP_ORIGIN)
        .send({
          visitorId,
          sessionId: session1,
          eventType: 'contact_submission',
          idempotencyKey: crypto.randomUUID(),
          demoCompanyId: company.id,
          pageUrl: '/contact',
          metadata: {
            contactName: `Buyer ${idx + 1}`,
            contactEmail: `buyer${idx + 1}@demo-${idx + 1}.example`,
            enquirySubject: 'ERP Evaluation',
            enquiryMessage: 'Requesting product walkthrough.',
          },
        });
      expect(contactRes.status).toBe(201);
      expect(contactRes.body.data.intentScore).toBe(80);
      expect(contactRes.body.data.intentLevel).toBe('high');

      // 6. Repeat visit in new session (+10 repeated_visit + 5 homepage_visit -> 95, high)
      const repeatRes = await request(ingestApp)
        .post('/api/v1/activities/ingest')
        .set('Origin', ERP_ORIGIN)
        .send({
          visitorId,
          sessionId: session2,
          eventType: 'homepage_visit',
          idempotencyKey: `${visitorId}:${company.id}:${session2}:homepage_visit`,
          demoCompanyId: company.id,
          pageUrl: '/',
          metadata: { pageTitle: 'NexusERP — Home' },
        });
      expect(repeatRes.status).toBe(201);
      expect(repeatRes.body.data.repeatedVisitActivity).toBeTruthy();
      expect(repeatRes.body.data.repeatedVisitActivity.pointsAwarded).toBe(10);
      expect(repeatRes.body.data.intentScore).toBe(95);
      expect(repeatRes.body.data.intentLevel).toBe('high');

      // 7. Score clamping at 100 (+15 brochure_download -> raw 110, clamped to 100)
      const clampRes = await request(ingestApp)
        .post('/api/v1/activities/ingest')
        .set('Origin', ERP_ORIGIN)
        .send({
          visitorId,
          sessionId: session2,
          eventType: 'brochure_download',
          idempotencyKey: crypto.randomUUID(),
          demoCompanyId: company.id,
          pageUrl: '/brochure',
          metadata: { brochureName: 'Implementation Guide' },
        });
      expect(clampRes.status).toBe(201);
      expect(clampRes.body.data.intentScore).toBe(100);
      expect(clampRes.body.data.intentLevel).toBe('high');

      // 8. Verify CRM Activity Timeline for this company contains all 8 events (7 primary + 1 repeated_visit)
      const timelineRes = await request(app)
        .get(`/api/v1/companies/${company.id}/activities`)
        .set('Origin', CRM_ORIGIN)
        .set('Cookie', cookies);
      expect(timelineRes.status).toBe(200);
      expect(timelineRes.body.data.activities).toHaveLength(8);
      for (const act of timelineRes.body.data.activities) {
        expect(String(act.company)).toBe(company.id);
      }

      // 9. Verify subsequent companies still have 0 score (cross-company isolation)
      if (idx + 1 < companies.length) {
        const nextCompanyDoc = await Company.findById(companies[idx + 1].id).lean();
        expect(nextCompanyDoc.intentScore).toBe(0);
        expect(nextCompanyDoc.intentLevel).toBe('low');
      }
    }

    // Re-running initialization does not duplicate companies or alter activity counts
    const rerun = await ensureDemoCompanies();
    expect(rerun.created).toBe(0);
    expect(rerun.totalDemoCompanies).toBe(10);
    const totalActivities = await Activity.countDocuments({});
    expect(totalActivities).toBe(80);
  });

  it('resets demo companies and activities without deleting unrelated CRM companies or users', async () => {
    await ensureDemoCompanies();
    const unrelated = await Company.create({
      name: 'Annova',
      industry: 'Retail',
      country: 'India',
      companySize: 'small',
      owner: salesManager._id,
      isDemoAccount: false,
      intentScore: 25,
      intentLevel: 'low',
    });

    const nexus = await Company.findOne({ domain: 'nothing.com' }).lean();
    await Activity.create({
      company: nexus._id,
      visitorId: crypto.randomUUID(),
      sessionId: crypto.randomUUID(),
      eventType: 'pricing_visit',
      pointsAwarded: 20,
      idempotencyKey: crypto.randomUUID(),
    });
    await Company.findByIdAndUpdate(nexus._id, { $set: { intentScore: 20, intentLevel: 'low' } });

    await Activity.create({
      company: unrelated._id,
      visitorId: crypto.randomUUID(),
      sessionId: crypto.randomUUID(),
      eventType: 'pricing_visit',
      pointsAwarded: 20,
      idempotencyKey: crypto.randomUUID(),
    });

    const resetResult = await resetDemoCompanies();
    expect(resetResult.deletedActivities).toBe(1);
    expect(resetResult.ensureResult.totalDemoCompanies).toBe(10);

    const refreshedNexus = await Company.findById(nexus._id).lean();
    expect(refreshedNexus.intentScore).toBe(0);
    expect(refreshedNexus.intentLevel).toBe('low');

    // Unrelated company and its activity are untouched
    const refreshedUnrelated = await Company.findById(unrelated._id).lean();
    expect(refreshedUnrelated).toBeTruthy();
    expect(refreshedUnrelated.intentScore).toBe(25);
    const unrelatedActivityCount = await Activity.countDocuments({ company: unrelated._id });
    expect(unrelatedActivityCount).toBe(1);

    // Users are untouched
    const userCount = await User.countDocuments({});
    expect(userCount).toBe(2);
  });

  it('preserves Option B unverified corporate email matching for Nexus (nothing.com) without demoCompanyId', async () => {
    await ensureDemoCompanies();

    const res = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: crypto.randomUUID(),
        sessionId: crypto.randomUUID(),
        eventType: 'contact_submission',
        idempotencyKey: crypto.randomUUID(),
        pageUrl: '/contact',
        metadata: {
          contactName: 'Unverified Visitor',
          contactEmail: 'alex@nothing.com',
          enquirySubject: 'Domain-matched enquiry',
        },
      });

    expect(res.status).toBe(201);
    expect(res.body.data.isVerifiedCompany).toBe(false);
    expect(res.body.data.lead.isVerifiedCompany).toBe(false);
    const contactCount = await Contact.countDocuments({});
    expect(contactCount).toBe(0);
  });
});
