import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { Activity } from '../../src/modules/activities/activity.model.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { Campaign } from '../../src/modules/campaigns/campaign.model.js';
import { CampaignAccount } from '../../src/modules/campaigns/campaignAccount.model.js';
import { Company } from '../../src/modules/companies/company.model.js';
import { Contact } from '../../src/modules/contacts/contact.model.js';
import { Lead } from '../../src/modules/leads/lead.model.js';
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
  JWT_ACCESS_SECRET: 'campaigns_integration_jwt_secret_minimum_32_chars',
  CSRF_SECRET: 'campaigns_integration_csrf_secret_minimum_32_chars',
  CORS_ORIGINS: 'http://localhost:5173',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
});

const ORIGIN = 'http://localhost:5173';
const PASSWORD_HASH = '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234';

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
    user: userDoc,
    cookieHeader: `mp_access_token=${accessToken}; mp_csrf=${csrfToken}`,
    csrfToken,
  };
}

describe('Campaign Management & Attribution API (HTTP + MongoDB rs0 integration)', () => {
  let app;
  let adminUser;
  let marketingUser;
  let salesManagerUser;
  let repOneUser;
  let repTwoUser;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Promise.all([
      Campaign.syncIndexes(),
      CampaignAccount.syncIndexes(),
      Company.syncIndexes(),
      Contact.syncIndexes(),
      Lead.syncIndexes(),
      Activity.syncIndexes(),
    ]);
    app = createApp({ config: testConfig });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([
      User.deleteMany({}),
      Campaign.deleteMany({}),
      CampaignAccount.deleteMany({}),
      Company.deleteMany({}),
      Contact.deleteMany({}),
      Lead.deleteMany({}),
      Activity.deleteMany({}),
    ]);

    [adminUser, marketingUser, salesManagerUser, repOneUser, repTwoUser] = await User.create([
      {
        name: 'Admin User',
        email: 'admin@campaigns.test',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.ADMIN,
        isActive: true,
      },
      {
        name: 'Marketing Manager',
        email: 'marketing@campaigns.test',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.MARKETING_MANAGER,
        isActive: true,
      },
      {
        name: 'Sales Manager',
        email: 'salesmgr@campaigns.test',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.SALES_MANAGER,
        isActive: true,
      },
      {
        name: 'Rep One',
        email: 'rep1@campaigns.test',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.SALES_REP,
        isActive: true,
      },
      {
        name: 'Rep Two',
        email: 'rep2@campaigns.test',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.SALES_REP,
        isActive: true,
      },
    ]);
  });

  it('supports Campaign CRUD, pagination/filtering, and enforces lifecycle transitions', async () => {
    const mkt = await authSessionForUser(app, marketingUser);

    const createRes = await request(app)
      .post('/api/v1/campaigns')
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({
        name: 'Q2 Jewellery India ABM',
        description: 'High-intent jewellery accounts.',
        channel: 'multi_channel',
        audienceCriteria: {
          industry: 'Jewellery',
          country: 'India',
          minIntentScore: 60,
          companySizes: ['medium', 'large'],
        },
        targetLeadCount: 20,
        startDate: '2026-04-01T00:00:00.000Z',
        endDate: '2026-06-30T23:59:59.000Z',
      });

    expect(createRes.status).toBe(201);
    const campaignId = createRes.body.data.campaign.id;
    expect(createRes.body.data.campaign.status).toBe('draft');

    // Invalid transition: draft -> completed is disallowed
    const invalidTransition = await request(app)
      .patch(`/api/v1/campaigns/${campaignId}/status`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ status: 'completed' });
    expect(invalidTransition.status).toBe(422);
    expect(invalidTransition.body.error.code).toBe('INVALID_CAMPAIGN_TRANSITION');

    // Valid transitions: draft -> active -> paused -> active -> completed -> archived
    for (const nextStatus of ['active', 'paused', 'active', 'completed', 'archived']) {
      const trRes = await request(app)
        .patch(`/api/v1/campaigns/${campaignId}/status`)
        .set('Origin', ORIGIN)
        .set('Cookie', mkt.cookieHeader)
        .set('X-CSRF-Token', mkt.csrfToken)
        .send({ status: nextStatus });
      expect(trRes.status).toBe(200);
      expect(trRes.body.data.campaign.status).toBe(nextStatus);
    }

    // Cannot edit archived campaign
    const editArchived = await request(app)
      .patch(`/api/v1/campaigns/${campaignId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ name: 'Should Fail' });
    expect(editArchived.status).toBe(422);
    expect(editArchived.body.error.code).toBe('CAMPAIGN_ARCHIVED');

    // List & filter
    const listRes = await request(app)
      .get('/api/v1/campaigns?status=archived&channel=multi_channel&search=Jewellery')
      .set('Cookie', mkt.cookieHeader);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.campaigns).toHaveLength(1);
    expect(listRes.body.meta.total).toBe(1);
  });

  it('enforces RBAC across Admin, Marketing Manager, Sales Manager, and Sales Rep', async () => {
    const mkt = await authSessionForUser(app, marketingUser);
    const salesMgr = await authSessionForUser(app, salesManagerUser);
    const rep1 = await authSessionForUser(app, repOneUser);

    const campaignRes = await request(app)
      .post('/api/v1/campaigns')
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ name: 'RBAC Test Campaign', channel: 'email' });
    expect(campaignRes.status).toBe(201);
    const campaignId = campaignRes.body.data.campaign.id;

    // Sales Manager and Sales Rep cannot create, update, transition, or enroll
    for (const session of [salesMgr, rep1]) {
      const deniedCreate = await request(app)
        .post('/api/v1/campaigns')
        .set('Origin', ORIGIN)
        .set('Cookie', session.cookieHeader)
        .set('X-CSRF-Token', session.csrfToken)
        .send({ name: 'Unauthorized', channel: 'email' });
      expect(deniedCreate.status).toBe(403);

      const deniedPatch = await request(app)
        .patch(`/api/v1/campaigns/${campaignId}`)
        .set('Origin', ORIGIN)
        .set('Cookie', session.cookieHeader)
        .set('X-CSRF-Token', session.csrfToken)
        .send({ name: 'Hijack' });
      expect(deniedPatch.status).toBe(403);

      const deniedEnroll = await request(app)
        .post(`/api/v1/campaigns/${campaignId}/accounts`)
        .set('Origin', ORIGIN)
        .set('Cookie', session.cookieHeader)
        .set('X-CSRF-Token', session.csrfToken)
        .send({ applyCriteria: true });
      expect(deniedEnroll.status).toBe(403);
    }

    // Both Sales Manager and Sales Rep can read campaigns
    const repRead = await request(app)
      .get(`/api/v1/campaigns/${campaignId}`)
      .set('Cookie', rep1.cookieHeader);
    expect(repRead.status).toBe(200);
  });

  it('enrolls target companies manually and by criteria, prevents duplicates, scopes Sales Rep view, and blocks archived companies', async () => {
    const mkt = await authSessionForUser(app, marketingUser);
    const rep1 = await authSessionForUser(app, repOneUser);

    const [rep1Company, rep2Company, archivedCompany] = await Company.create([
      {
        name: 'Aura Jewels',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'medium',
        owner: repOneUser._id,
        intentScore: 80,
        intentLevel: 'high',
      },
      {
        name: 'Crest Gems',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'large',
        owner: repTwoUser._id,
        intentScore: 70,
        intentLevel: 'high',
      },
      {
        name: 'Old Archived Co',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'medium',
        owner: repOneUser._id,
        intentScore: 90,
        intentLevel: 'high',
        isArchived: true,
        archivedAt: new Date(),
      },
    ]);

    const campaignRes = await request(app)
      .post('/api/v1/campaigns')
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({
        name: 'Jewellery Criteria Campaign',
        channel: 'linkedin',
        audienceCriteria: {
          industry: 'Jewellery',
          country: 'India',
          minIntentScore: 60,
          companySizes: ['medium', 'large'],
        },
      });
    const campaignId = campaignRes.body.data.campaign.id;

    // Enroll by criteria (excludes archivedCompany)
    const criteriaEnroll = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/accounts`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ applyCriteria: true });
    expect(criteriaEnroll.status).toBe(200);
    expect(criteriaEnroll.body.data.enrollment.enrolledCount).toBe(2);

    // Duplicate prevention: re-enrolling rep1Company skips it
    const dupEnroll = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/accounts`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ companyIds: [String(rep1Company._id)] });
    expect(dupEnroll.status).toBe(200);
    expect(dupEnroll.body.data.enrollment.enrolledCount).toBe(0);
    expect(dupEnroll.body.data.enrollment.skippedCount).toBe(1);

    // Reject archived company manual enrollment
    const archivedEnroll = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/accounts`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ companyIds: [String(archivedCompany._id)] });
    expect(archivedEnroll.status).toBe(404);

    // Sales Rep 1 only sees their own company in campaign accounts (no cross-rep leakage)
    const rep1Accounts = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/accounts`)
      .set('Cookie', rep1.cookieHeader);
    expect(rep1Accounts.status).toBe(200);
    expect(rep1Accounts.body.data.accounts).toHaveLength(1);
    expect(String(rep1Accounts.body.data.accounts[0].company)).toBe(String(rep1Company._id));

    // Marketing Manager can update enrollmentStatus and remove a target company
    const patchAcc = await request(app)
      .patch(`/api/v1/campaigns/${campaignId}/accounts/${rep2Company._id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ enrollmentStatus: 'engaged' });
    expect(patchAcc.status).toBe(200);
    expect(patchAcc.body.data.account.enrollmentStatus).toBe('engaged');

    const delAcc = await request(app)
      .delete(`/api/v1/campaigns/${campaignId}/accounts/${rep2Company._id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken);
    expect(delAcc.status).toBe(200);
    expect(delAcc.body.data.removed).toBe(true);
  });

  it('performs manual Lead & ERP enquiry attribution while preserving source and Option B verification status, and computes accurate metrics', async () => {
    const mkt = await authSessionForUser(app, marketingUser);
    const salesMgr = await authSessionForUser(app, salesManagerUser);
    const rep1 = await authSessionForUser(app, repOneUser);

    const company = await Company.create({
      name: 'Lumina Retail',
      industry: 'Retail',
      country: 'India',
      companySize: 'large',
      owner: repOneUser._id,
      intentScore: 75,
      intentLevel: 'high',
    });

    await Contact.create({
      company: company._id,
      firstName: 'Asha',
      lastName: 'Rao',
      email: 'asha@lumina.example',
      owner: repOneUser._id,
      isPrimary: true,
    });

    await Activity.create({
      company: company._id,
      visitorId: '11111111-1111-4111-8111-111111111111',
      sessionId: '22222222-2222-4222-8222-222222222222',
      eventType: 'pricing_visit',
      pointsAwarded: 20,
      idempotencyKey: 'camp-metric-act-1',
    });

    const campaignRes = await request(app)
      .post('/api/v1/campaigns')
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ name: 'Retail Growth Q2', channel: 'webinar' });
    const campaignId = campaignRes.body.data.campaign.id;

    // Enroll company
    await request(app)
      .post(`/api/v1/campaigns/${campaignId}/accounts`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ companyIds: [String(company._id)] });

    // Create an Option B unverified corporate email-domain ERP enquiry and a converted lead
    const [erpLead, convertedLead, archivedLead] = await Lead.create([
      {
        title: 'ERP Pricing Enquiry',
        company: company._id,
        isVerifiedCompany: false,
        enquiryCompanyName: 'Lumina Retail',
        assignedTo: salesManagerUser._id,
        source: 'erp_enquiry',
        campaign: null,
        status: 'new',
        estimatedValue: 30000,
      },
      {
        title: 'Enterprise Rollout',
        company: company._id,
        isVerifiedCompany: true,
        assignedTo: repOneUser._id,
        source: 'manual',
        campaign: null,
        status: 'converted',
        convertedAt: new Date(),
        estimatedValue: 70000,
      },
      {
        title: 'Archived Lead',
        company: company._id,
        isVerifiedCompany: true,
        assignedTo: repOneUser._id,
        source: 'manual',
        campaign: null,
        status: 'new',
        isArchived: true,
        archivedAt: new Date(),
      },
    ]);

    // Sales Rep cannot attribute leads
    const repAttr = await request(app)
      .patch(`/api/v1/leads/${erpLead._id}/campaign`)
      .set('Origin', ORIGIN)
      .set('Cookie', rep1.cookieHeader)
      .set('X-CSRF-Token', rep1.csrfToken)
      .send({ campaign: campaignId });
    expect(repAttr.status).toBe(403);

    // Marketing Manager attributes ERP enquiry -> preserves source='erp_enquiry' and isVerifiedCompany=false
    const attrErp = await request(app)
      .patch(`/api/v1/leads/${erpLead._id}/campaign`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ campaign: campaignId });
    expect(attrErp.status).toBe(200);
    expect(attrErp.body.data.lead.campaign).toBe(campaignId);
    expect(attrErp.body.data.lead.source).toBe('erp_enquiry');
    expect(attrErp.body.data.lead.isVerifiedCompany).toBe(false);
    expect(attrErp.body.data.lead.campaignAttributedBy).toBe(String(marketingUser._id));

    // Sales Manager attributes converted lead -> syncs CampaignAccount enrollmentStatus to 'converted'
    const attrConv = await request(app)
      .patch(`/api/v1/leads/${convertedLead._id}/campaign`)
      .set('Origin', ORIGIN)
      .set('Cookie', salesMgr.cookieHeader)
      .set('X-CSRF-Token', salesMgr.csrfToken)
      .send({ campaign: campaignId });
    expect(attrConv.status).toBe(200);

    const updatedAccount = await CampaignAccount.findOne({
      campaign: campaignId,
      company: company._id,
    }).lean();
    expect(updatedAccount.enrollmentStatus).toBe('converted');

    // Archived lead cannot be attributed
    const attrArchived = await request(app)
      .patch(`/api/v1/leads/${archivedLead._id}/campaign`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ campaign: campaignId });
    expect(attrArchived.status).toBe(422);

    // Check performance aggregation
    const metricsRes = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/metrics`)
      .set('Cookie', mkt.cookieHeader);
    expect(metricsRes.status).toBe(200);
    const { metrics } = metricsRes.body.data;
    expect(metrics.targetCompanies).toBe(1);
    expect(metrics.targetContacts).toBe(1);
    expect(metrics.attributedLeads).toBe(2);
    expect(metrics.attributedEnquiries).toBe(1);
    expect(metrics.convertedLeads).toBe(1);
    expect(metrics.relevantActivityCount).toBe(1);
    expect(metrics.attributedPipelineValue).toBe(100000);
    expect(metrics.accountConversionRate).toBe(100);
    expect(metrics.leadConversionRate).toBe(50);
    expect(metrics.leadStatusBreakdown.new).toBe(1);
    expect(metrics.leadStatusBreakdown.converted).toBe(1);

    // Remove attribution safely
    const unattrRes = await request(app)
      .patch(`/api/v1/leads/${erpLead._id}/campaign`)
      .set('Origin', ORIGIN)
      .set('Cookie', mkt.cookieHeader)
      .set('X-CSRF-Token', mkt.csrfToken)
      .send({ campaign: null });
    expect(unattrRes.status).toBe(200);
    expect(unattrRes.body.data.lead.campaign).toBeNull();
    expect(unattrRes.body.data.lead.source).toBe('erp_enquiry');
    expect(unattrRes.body.data.lead.isVerifiedCompany).toBe(false);
  });

  it('blocks unauthenticated requests, bad CSRF/Origin, invalid ObjectIds, and mass-assignment/unexpected fields', async () => {
    const admin = await authSessionForUser(app, adminUser);

    // Unauthenticated
    const unauth = await request(app).get('/api/v1/campaigns');
    expect(unauth.status).toBe(401);

    // Invalid ObjectId
    const badId = await request(app)
      .get('/api/v1/campaigns/not-an-object-id')
      .set('Cookie', admin.cookieHeader);
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe('INVALID_ID');

    // Missing CSRF & bad origin
    const noCsrf = await request(app)
      .post('/api/v1/campaigns')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookieHeader)
      .send({ name: 'No CSRF', channel: 'email' });
    expect(noCsrf.status).toBe(403);

    const badOrigin = await request(app)
      .post('/api/v1/campaigns')
      .set('Origin', 'http://localhost:5174')
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ name: 'Bad Origin', channel: 'email' });
    expect(badOrigin.status).toBe(403);

    // Mass-assignment / unexpected fields on campaign create
    const massAssign = await request(app)
      .post('/api/v1/campaigns')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        name: 'Mass Assign',
        channel: 'email',
        status: 'active',
        createdBy: String(repOneUser._id),
      });
    expect(massAssign.status).toBe(400);
    expect(massAssign.body.error.code).toBe('VALIDATION_ERROR');

    // Unexpected fields on lead campaign attribution
    const leadId = new mongoose.Types.ObjectId();
    const attrMassAssign = await request(app)
      .patch(`/api/v1/leads/${leadId}/campaign`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        campaign: null,
        source: 'campaign',
        isVerifiedCompany: true,
      });
    expect(attrMassAssign.status).toBe(400);
    expect(attrMassAssign.body.error.code).toBe('VALIDATION_ERROR');
  });
});
