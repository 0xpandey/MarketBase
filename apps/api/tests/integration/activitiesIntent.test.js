import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { Activity } from '../../src/modules/activities/activity.model.js';
import { RefreshToken } from '../../src/modules/auth/refreshToken.model.js';
import { hashPassword } from '../../src/modules/auth/password.utils.js';
import { Company } from '../../src/modules/companies/company.model.js';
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
const VISITOR_A = '11111111-1111-4111-8111-111111111111';
const SESSION_1 = '22222222-2222-4222-8222-222222222222';
const SESSION_2 = '33333333-3333-4333-8333-333333333333';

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
  const nextCsrfCookie = nextCookies.find((c) => c.startsWith('mp_csrf='));
  const nextCsrf = nextCsrfCookie
    ? decodeURIComponent(nextCsrfCookie.split(';')[0].split('=')[1])
    : csrfToken;

  return { cookies: nextCookies, csrfToken: nextCsrf };
}

describe('Activities Ingestion, Idempotency & Intent Scoring (HTTP + MongoDB rs0 integration)', () => {
  let app;
  let adminUser;
  let salesManager;
  let salesRep1;
  let salesRep2;
  let marketingManager;
  let demoCompany;
  let nonDemoCompany;
  let archivedDemoCompany;

  beforeAll(async () => {
    const config = loadEnvConfig(TEST_ENV);
    await connectTestDb(config.mongoUri);
    await Promise.all([
      User.init(),
      RefreshToken.init(),
      Company.init(),
      Contact.init(),
      Lead.init(),
      Activity.init(),
    ]);
    app = createApp({ config });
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

    const pwHash = await hashPassword('StrongPass!123');
    [adminUser, salesManager, salesRep1, salesRep2, marketingManager] = await User.create([
      { name: 'Admin User', email: 'admin@mp.local', passwordHash: pwHash, role: USER_ROLES.ADMIN },
      {
        name: 'Sales Manager',
        email: 'mgr@mp.local',
        passwordHash: pwHash,
        role: USER_ROLES.SALES_MANAGER,
      },
      { name: 'Rep One', email: 'rep1@mp.local', passwordHash: pwHash, role: USER_ROLES.SALES_REP },
      { name: 'Rep Two', email: 'rep2@mp.local', passwordHash: pwHash, role: USER_ROLES.SALES_REP },
      {
        name: 'Marketing Mgr',
        email: 'mkt@mp.local',
        passwordHash: pwHash,
        role: USER_ROLES.MARKETING_MANAGER,
      },
    ]);

    [demoCompany, nonDemoCompany, archivedDemoCompany] = await Company.create([
      {
        name: 'Aura Jewels Pvt Ltd',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'medium',
        domain: 'aurajewels.com',
        owner: salesRep1._id,
        isDemoAccount: true,
      },
      {
        name: 'Crest Mfg Corp',
        industry: 'Manufacturing',
        country: 'Germany',
        companySize: 'large',
        domain: 'crestmfg.de',
        owner: salesRep2._id,
        isDemoAccount: false,
      },
      {
        name: 'Archived Demo Co',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'small',
        domain: 'archiveddemo.com',
        owner: salesRep1._id,
        isDemoAccount: true,
        isArchived: true,
        archivedAt: new Date(),
      },
    ]);
  });

  afterAll(async () => {
    assertIsolatedTestDb();
    await Promise.all([
      Activity.deleteMany({}),
      Lead.deleteMany({}),
      Contact.deleteMany({}),
      Company.deleteMany({}),
      RefreshToken.deleteMany({}),
      User.deleteMany({}),
    ]);
    await disconnectTestDb();
  });

  it('lists only active demo-eligible companies on GET /api/v1/activities/demo-companies', async () => {
    const res = await request(app)
      .get('/api/v1/activities/demo-companies')
      .set('Origin', ERP_ORIGIN);

    expect(res.status).toBe(200);
    expect(res.body.data.companies).toEqual([
      { id: String(demoCompany._id), name: 'Aura Jewels Pvt Ltd' },
    ]);

    const badOrigin = await request(app)
      .get('/api/v1/activities/demo-companies')
      .set('Origin', 'http://evil.example');
    expect(badOrigin.status).toBe(403);
  });

  it('rejects unexpected fields, untrusted campaignId, client repeated_visit, and >16KB payloads', async () => {
    const unexpectedField = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'pricing_visit',
        idempotencyKey: 'k-unexpected',
        demoCompanyId: String(demoCompany._id),
        campaignId: String(new mongoose.Types.ObjectId()),
        pointsAwarded: 100,
      });
    expect(unexpectedField.status).toBe(400);

    const clientRepeat = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'repeated_visit',
        idempotencyKey: 'k-repeat',
        demoCompanyId: String(demoCompany._id),
      });
    expect(clientRepeat.status).toBe(400);

    const nonDemo = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'homepage_visit',
        idempotencyKey: 'k-nondemo',
        demoCompanyId: String(nonDemoCompany._id),
      });
    expect(nonDemo.status).toBe(400);
    expect(nonDemo.body.error.code).toBe('INVALID_DEMO_COMPANY');

    const archivedRes = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'homepage_visit',
        idempotencyKey: 'k-archived',
        demoCompanyId: String(archivedDemoCompany._id),
      });
    expect(archivedRes.status).toBe(404);

    const oversized = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'homepage_visit',
        idempotencyKey: 'k-big',
        demoCompanyId: String(demoCompany._id),
        metadata: { pageTitle: 'x'.repeat(20 * 1024) },
      });
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(await Activity.countDocuments({ idempotencyKey: 'k-big' })).toBe(0);
    expect(await Lead.countDocuments({})).toBe(0);
  });

  it('accumulates deterministic intent weights, detects repeated_visit in new session, and caps at 100', async () => {
    // Session 1: homepage (+5) + product (+10) + pricing (+20) + brochure (+15) = 50 (medium)
    const r1 = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'homepage_visit',
        idempotencyKey: `${VISITOR_A}:${demoCompany._id}:${SESSION_1}:homepage_visit`,
        demoCompanyId: String(demoCompany._id),
        metadata: { pageTitle: 'Home' },
      });
    expect(r1.status).toBe(201);
    expect(r1.body.data.intentScore).toBe(5);
    expect(r1.body.data.intentLevel).toBe('low');

    await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'product_visit',
        idempotencyKey: `${VISITOR_A}:${demoCompany._id}:${SESSION_1}:product_visit`,
        demoCompanyId: String(demoCompany._id),
        metadata: { pageTitle: 'Product' },
      });

    await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'pricing_visit',
        idempotencyKey: `${VISITOR_A}:${demoCompany._id}:${SESSION_1}:pricing_visit`,
        demoCompanyId: String(demoCompany._id),
        metadata: { pageTitle: 'Pricing' },
      });

    const r4 = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'brochure_download',
        idempotencyKey: 'brochure-1',
        demoCompanyId: String(demoCompany._id),
        metadata: { brochureName: 'NexusERP_2026_Overview.pdf', brochureVersion: '2026.1' },
      });
    expect(r4.status).toBe(201);
    expect(r4.body.data.intentScore).toBe(50);
    expect(r4.body.data.intentLevel).toBe('medium');

    // Session 2: pricing (+20) + automatic repeated_visit (+10) = 80 (high)
    const r5 = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_2,
        eventType: 'pricing_visit',
        idempotencyKey: `${VISITOR_A}:${demoCompany._id}:${SESSION_2}:pricing_visit`,
        demoCompanyId: String(demoCompany._id),
        metadata: { pageTitle: 'Pricing' },
      });
    expect(r5.status).toBe(201);
    expect(r5.body.data.repeatedVisitActivity).toBeTruthy();
    expect(r5.body.data.repeatedVisitActivity.pointsAwarded).toBe(10);
    expect(r5.body.data.intentScore).toBe(80);
    expect(r5.body.data.intentLevel).toBe('high');

    // Contact submission (+30) => raw 110, capped at 100
    const r6 = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_2,
        eventType: 'contact_submission',
        idempotencyKey: 'contact-cap-100',
        demoCompanyId: String(demoCompany._id),
        metadata: {
          contactName: 'Priya Shah',
          contactEmail: 'priya@aurajewels.com',
          enquirySubject: 'Enterprise Demo',
        },
      });
    expect(r6.status).toBe(201);
    expect(r6.body.data.intentScore).toBe(100);
    expect(r6.body.data.intentLevel).toBe('high');
    expect(r6.body.data.lead.campaign).toBeNull();
    expect(r6.body.data.lead.source).toBe('erp_enquiry');
    expect(r6.body.data.lead.isVerifiedCompany).toBe(true);
  });

  it('handles sequential and concurrent duplicate submissions idempotently without double-counting', async () => {
    const payload = {
      visitorId: VISITOR_A,
      sessionId: SESSION_1,
      eventType: 'pricing_visit',
      idempotencyKey: 'concurrent-dup-key-1',
      demoCompanyId: String(demoCompany._id),
      metadata: { pageTitle: 'Pricing' },
    };

    const responses = await Promise.all([
      request(app).post('/api/v1/activities/ingest').set('Origin', ERP_ORIGIN).send(payload),
      request(app).post('/api/v1/activities/ingest').set('Origin', ERP_ORIGIN).send(payload),
      request(app).post('/api/v1/activities/ingest').set('Origin', ERP_ORIGIN).send(payload),
    ]);

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toContain(201);
    for (const r of responses) {
      expect([200, 201]).toContain(r.status);
    }

    const updated = await Company.findById(demoCompany._id);
    expect(updated.intentScore).toBe(20);
    expect(await Activity.countDocuments({ company: demoCompany._id })).toBe(1);
  });

  it('handles corporate email-domain matching and unverified enquiries safely', async () => {
    // 1. Corporate email matching non-demo company (crestmfg.de)
    const corpMatchPayload = {
      visitorId: VISITOR_A,
      sessionId: SESSION_1,
      eventType: 'contact_submission',
      idempotencyKey: 'corp-match-1',
      metadata: {
        contactName: 'Hans Weber',
        contactEmail: 'hans@crestmfg.de',
        enquirySubject: 'ERP Quote',
      },
    };
    const matchedRes = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send(corpMatchPayload);
    expect(matchedRes.status).toBe(201);
    expect(matchedRes.body.data.isVerifiedCompany).toBe(false);
    expect(String(matchedRes.body.data.companyId)).toBe(String(nonDemoCompany._id));
    expect(String(matchedRes.body.data.lead.company)).toBe(String(nonDemoCompany._id));
    expect(matchedRes.body.data.lead.isVerifiedCompany).toBe(false);
    expect(matchedRes.body.data.lead.contact).toBeNull();
    expect(matchedRes.body.data.lead.campaign).toBeNull();
    expect(matchedRes.body.data.lead.source).toBe('erp_enquiry');
    expect(matchedRes.body.data.intentScore).toBe(30);
    // Option B: Do not create a Contact that appears verified from an unverified submission
    expect(await Contact.countDocuments({ company: nonDemoCompany._id })).toBe(0);

    // Duplicate corporate-matched submission remains idempotent and preserves isVerifiedCompany: false
    const matchedRetry = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send(corpMatchPayload);
    expect(matchedRetry.status).toBe(200);
    expect(matchedRetry.body.data.deduplicated).toBe(true);
    expect(matchedRetry.body.data.isVerifiedCompany).toBe(false);
    expect(await Lead.countDocuments({ enquiryIdempotencyKey: 'corp-match-1' })).toBe(1);

    // Client-supplied verification/campaign override fields must be rejected
    const overrideAttempt = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        ...corpMatchPayload,
        idempotencyKey: 'corp-override-attempt',
        isVerifiedCompany: true,
      });
    expect(overrideAttempt.status).toBe(400);

    // Unmatched corporate domain -> unverified enquiry (company: null)
    const unmatchedCorpRes = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'contact_submission',
        idempotencyKey: 'unmatched-corp-1',
        metadata: {
          contactName: 'Alice Smith',
          contactEmail: 'alice@unknowncorp.example',
          companyName: 'Unknown Corp',
          enquirySubject: 'ERP Inquiry',
        },
      });
    expect(unmatchedCorpRes.status).toBe(201);
    expect(unmatchedCorpRes.body.data.isVerifiedCompany).toBe(false);
    expect(unmatchedCorpRes.body.data.companyId).toBeNull();
    expect(unmatchedCorpRes.body.data.lead.company).toBeNull();
    expect(unmatchedCorpRes.body.data.lead.enquiryCompanyName).toBe('Unknown Corp');
    expect(unmatchedCorpRes.body.data.lead.campaign).toBeNull();
    expect(unmatchedCorpRes.body.data.lead.source).toBe('erp_enquiry');

    // 2. Consumer email (gmail.com) -> unverified enquiry (never auto-creates Company)
    const unverifiedPayload = {
      visitorId: VISITOR_A,
      sessionId: SESSION_1,
      eventType: 'contact_submission',
      idempotencyKey: 'unverified-enquiry-1',
      metadata: {
        contactName: 'Rohan Mehta',
        contactEmail: 'rohan@gmail.com',
        companyName: 'Apex Gems Co.',
        enquirySubject: 'Demo Request',
      },
    };
    const unverifiedRes = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send(unverifiedPayload);
    expect(unverifiedRes.status).toBe(201);
    expect(unverifiedRes.body.data.isVerifiedCompany).toBe(false);
    expect(unverifiedRes.body.data.companyId).toBeNull();
    expect(unverifiedRes.body.data.lead.company).toBeNull();
    expect(unverifiedRes.body.data.lead.enquiryCompanyName).toBe('Apex Gems Co.');
    expect(unverifiedRes.body.data.lead.campaign).toBeNull();
    expect(unverifiedRes.body.data.lead.source).toBe('erp_enquiry');
    expect(String(unverifiedRes.body.data.lead.assignedTo)).toBe(String(salesManager._id));

    // Retry same unverified enquiry -> idempotent 200, no duplicate lead
    const unverifiedRetry = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send(unverifiedPayload);
    expect(unverifiedRetry.status).toBe(200);
    expect(unverifiedRetry.body.data.deduplicated).toBe(true);
    expect(await Lead.countDocuments({ enquiryIdempotencyKey: 'unverified-enquiry-1' })).toBe(1);
    expect(await Company.countDocuments({})).toBe(3);
  });

  it('rolls back partial writes if a transaction error occurs during contact_submission', async () => {
    const spy = vi.spyOn(Lead, 'create').mockRejectedValueOnce(new Error('Simulated DB failure'));

    const res = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'contact_submission',
        idempotencyKey: 'rollback-test-1',
        demoCompanyId: String(demoCompany._id),
        metadata: {
          contactName: 'Rollback User',
          contactEmail: 'rollback@aurajewels.com',
        },
      });

    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(await Contact.countDocuments({ email: 'rollback@aurajewels.com' })).toBe(0);
    expect(await Activity.countDocuments({ idempotencyKey: 'rollback-test-1' })).toBe(0);
    const unchanged = await Company.findById(demoCompany._id);
    expect(unchanged.intentScore).toBe(0);
  });

  it('enforces RBAC and ownership on GET /api/v1/companies/:id/activities and POST /intent/recalculate', async () => {
    await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'pricing_visit',
        idempotencyKey: 'rbac-act-1',
        demoCompanyId: String(demoCompany._id),
        metadata: { pageTitle: 'Pricing' },
      });

    // Unauthenticated
    const unauth = await request(app).get(`/api/v1/companies/${demoCompany._id}/activities`);
    expect(unauth.status).toBe(401);

    // Rep1 owns demoCompany -> 200
    const rep1Auth = await loginAs(app, 'rep1@mp.local', 'StrongPass!123');
    const rep1Acts = await request(app)
      .get(`/api/v1/companies/${demoCompany._id}/activities`)
      .set('Cookie', rep1Auth.cookies);
    expect(rep1Acts.status).toBe(200);
    expect(rep1Acts.body.data.activities).toHaveLength(1);

    // Rep2 does NOT own demoCompany -> 403
    const rep2Auth = await loginAs(app, 'rep2@mp.local', 'StrongPass!123');
    const rep2Acts = await request(app)
      .get(`/api/v1/companies/${demoCompany._id}/activities`)
      .set('Cookie', rep2Auth.cookies);
    expect(rep2Acts.status).toBe(403);

    // Rep1 cannot recalculate intent -> 403
    const rep1Recalc = await request(app)
      .post(`/api/v1/companies/${demoCompany._id}/intent/recalculate`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', rep1Auth.cookies)
      .set('X-CSRF-Token', rep1Auth.csrfToken);
    expect(rep1Recalc.status).toBe(403);

    // Marketing Manager can read activities (200) but cannot recalculate (403)
    const mktAuth = await loginAs(app, 'mkt@mp.local', 'StrongPass!123');
    const mktActs = await request(app)
      .get(`/api/v1/companies/${demoCompany._id}/activities`)
      .set('Cookie', mktAuth.cookies);
    expect(mktActs.status).toBe(200);

    // Corrupt company score manually and verify Sales Manager deterministic recalculation restores 20
    await Company.findByIdAndUpdate(demoCompany._id, { $set: { intentScore: 99, intentLevel: 'high' } });
    const mgrAuth = await loginAs(app, 'mgr@mp.local', 'StrongPass!123');
    const mgrRecalc = await request(app)
      .post(`/api/v1/companies/${demoCompany._id}/intent/recalculate`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', mgrAuth.cookies)
      .set('X-CSRF-Token', mgrAuth.csrfToken);
    expect(mgrRecalc.status).toBe(200);
    expect(mgrRecalc.body.data.intentScore).toBe(20);
    expect(mgrRecalc.body.data.intentLevel).toBe('low');

    // Admin can also recalculate
    const adminAuth = await loginAs(app, 'admin@mp.local', 'StrongPass!123');
    const adminRecalc = await request(app)
      .post(`/api/v1/companies/${demoCompany._id}/intent/recalculate`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', adminAuth.cookies)
      .set('X-CSRF-Token', adminAuth.csrfToken);
    expect(adminRecalc.status).toBe(200);
  });

  it('prevents same-session page-view score inflation with arbitrary idempotencyKeys and rate-limits contact submissions', async () => {
    // Same (visitorId, company, sessionId, pricing_visit) with different idempotencyKeys only scores once
    const first = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'pricing_visit',
        idempotencyKey: 'arbitrary-key-1',
        demoCompanyId: String(demoCompany._id),
        metadata: { pageTitle: 'Pricing' },
      });
    expect(first.status).toBe(201);
    expect(first.body.data.intentScore).toBe(20);

    const replayDifferentKey = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'pricing_visit',
        idempotencyKey: 'arbitrary-key-2',
        demoCompanyId: String(demoCompany._id),
        metadata: { pageTitle: 'Pricing' },
      });
    expect(replayDifferentKey.status).toBe(200);
    expect(replayDifferentKey.body.data.deduplicated).toBe(true);
    expect(replayDifferentKey.body.data.intentScore).toBe(20);
    expect(await Activity.countDocuments({ company: demoCompany._id })).toBe(1);

    // Secondary rate limit on contact_submission (10 req / 15m per IP) using a fresh app instance
    const isolatedApp = createApp({ config: loadEnvConfig(TEST_ENV) });
    for (let i = 1; i <= 10; i += 1) {
      const res = await request(isolatedApp)
        .post('/api/v1/activities/ingest')
        .set('Origin', ERP_ORIGIN)
        .send({
          visitorId: VISITOR_A,
          sessionId: SESSION_1,
          eventType: 'contact_submission',
          idempotencyKey: `rate-limit-contact-${i}`,
          metadata: {
            contactName: 'Spam Test',
            contactEmail: `spam${i}@gmail.com`,
            companyName: 'Spam Co',
          },
        });
      expect(res.status).toBe(201);
    }

    const eleventh = await request(isolatedApp)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: VISITOR_A,
        sessionId: SESSION_1,
        eventType: 'contact_submission',
        idempotencyKey: 'rate-limit-contact-11',
        metadata: {
          contactName: 'Spam Test',
          contactEmail: 'spam11@gmail.com',
          companyName: 'Spam Co',
        },
      });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error.code).toBe('RATE_LIMITED');
  });

  it('completes end-to-end ERP demo ingestion to CRM Company Detail and Leads visibility', async () => {
    // 1. Fetch demo companies
    const demoList = await request(app)
      .get('/api/v1/activities/demo-companies')
      .set('Origin', ERP_ORIGIN);
    expect(demoList.status).toBe(200);
    const targetDemoId = demoList.body.data.companies[0].id;

    // 2. Emit homepage (+5), pricing (+20), brochure (+15), contact (+30) => 70 (high)
    await request(app).post('/api/v1/activities/ingest').set('Origin', ERP_ORIGIN).send({
      visitorId: VISITOR_A,
      sessionId: SESSION_1,
      eventType: 'homepage_visit',
      idempotencyKey: `${VISITOR_A}:${targetDemoId}:${SESSION_1}:homepage_visit`,
      demoCompanyId: targetDemoId,
      metadata: { pageTitle: 'Home' },
    });
    await request(app).post('/api/v1/activities/ingest').set('Origin', ERP_ORIGIN).send({
      visitorId: VISITOR_A,
      sessionId: SESSION_1,
      eventType: 'pricing_visit',
      idempotencyKey: `${VISITOR_A}:${targetDemoId}:${SESSION_1}:pricing_visit`,
      demoCompanyId: targetDemoId,
      metadata: { pageTitle: 'Pricing' },
    });
    await request(app).post('/api/v1/activities/ingest').set('Origin', ERP_ORIGIN).send({
      visitorId: VISITOR_A,
      sessionId: SESSION_1,
      eventType: 'brochure_download',
      idempotencyKey: 'e2e-brochure-1',
      demoCompanyId: targetDemoId,
      metadata: { brochureName: 'NexusERP_2026_Overview.pdf', brochureVersion: '2026.1' },
    });
    await request(app).post('/api/v1/activities/ingest').set('Origin', ERP_ORIGIN).send({
      visitorId: VISITOR_A,
      sessionId: SESSION_1,
      eventType: 'contact_submission',
      idempotencyKey: 'e2e-contact-1',
      demoCompanyId: targetDemoId,
      metadata: {
        contactName: 'Priya Shah',
        contactEmail: 'priya@aurajewels.com',
        enquirySubject: 'Suite Rollout',
      },
    });

    // 3. CRM Sales Rep (owner) reads Company Detail, Activity Timeline, and Leads
    const repAuth = await loginAs(app, 'rep1@mp.local', 'StrongPass!123');
    const companyRes = await request(app)
      .get(`/api/v1/companies/${targetDemoId}`)
      .set('Cookie', repAuth.cookies);
    expect(companyRes.status).toBe(200);
    expect(companyRes.body.data.company.intentScore).toBe(70);
    expect(companyRes.body.data.company.intentLevel).toBe('high');

    const timelineRes = await request(app)
      .get(`/api/v1/companies/${targetDemoId}/activities`)
      .set('Cookie', repAuth.cookies);
    expect(timelineRes.status).toBe(200);
    expect(timelineRes.body.data.activities).toHaveLength(4);

    const leadsRes = await request(app)
      .get(`/api/v1/leads?company=${targetDemoId}`)
      .set('Cookie', repAuth.cookies);
    expect(leadsRes.status).toBe(200);
    expect(leadsRes.body.data.leads).toHaveLength(1);
    expect(leadsRes.body.data.leads[0].source).toBe('erp_enquiry');
    expect(leadsRes.body.data.leads[0].campaign).toBeNull();
  });
});
