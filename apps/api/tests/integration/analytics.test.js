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
  JWT_ACCESS_SECRET: 'analytics_integration_jwt_secret_minimum_32_chars',
  CSRF_SECRET: 'analytics_integration_csrf_secret_minimum_32_chars',
  CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
});

const PASSWORD_HASH = '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234';

function authCookieForUser(userDoc) {
  const accessToken = signAccessToken(
    { sub: String(userDoc._id), role: userDoc.role },
    { secret: testConfig.jwtAccessSecret, expiresInSeconds: testConfig.jwtAccessExpiresInSeconds }
  );
  return `mp_access_token=${accessToken}`;
}

describe('Analytics & BI API (HTTP + MongoDB rs0 integration)', () => {
  let app;
  let adminUser;
  let salesManagerUser;
  let repOneUser;
  let repTwoUser;
  let marketingUser;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Promise.all([
      Company.syncIndexes(),
      Lead.syncIndexes(),
      Activity.syncIndexes(),
      Campaign.syncIndexes(),
      CampaignAccount.syncIndexes(),
    ]);
    app = createApp({ config: testConfig });
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([
      Activity.deleteMany({}),
      CampaignAccount.deleteMany({}),
      Campaign.deleteMany({}),
      Lead.deleteMany({}),
      Company.deleteMany({}),
      User.deleteMany({}),
    ]);

    [adminUser, salesManagerUser, repOneUser, repTwoUser, marketingUser] = await User.create([
      {
        name: 'Admin Analytics',
        email: 'admin.analytics@marketpulse.local',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.ADMIN,
        isActive: true,
      },
      {
        name: 'Sales Manager Analytics',
        email: 'sm.analytics@marketpulse.local',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.SALES_MANAGER,
        isActive: true,
      },
      {
        name: 'Rep One',
        email: 'rep1.analytics@marketpulse.local',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.SALES_REP,
        isActive: true,
      },
      {
        name: 'Rep Two',
        email: 'rep2.analytics@marketpulse.local',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.SALES_REP,
        isActive: true,
      },
      {
        name: 'Marketing Manager',
        email: 'mkt.analytics@marketpulse.local',
        passwordHash: PASSWORD_HASH,
        role: USER_ROLES.MARKETING_MANAGER,
        isActive: true,
      },
    ]);
  });

  afterAll(async () => {
    assertIsolatedTestDb();
    await disconnectTestDb();
  });

  it('rejects unauthenticated requests across all analytics endpoints', async () => {
    const endpoints = [
      '/api/v1/analytics/overview',
      '/api/v1/analytics/leads',
      '/api/v1/analytics/intent',
      '/api/v1/analytics/campaigns',
      '/api/v1/analytics/activities',
    ];

    for (const url of endpoints) {
      const res = await request(app).get(url);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  it('handles empty datasets cleanly without fabricated percentages or NaN', async () => {
    const cookie = authCookieForUser(adminUser);

    const [ov, ld, intent, camp, act] = await Promise.all([
      request(app).get('/api/v1/analytics/overview').set('Cookie', cookie),
      request(app).get('/api/v1/analytics/leads').set('Cookie', cookie),
      request(app).get('/api/v1/analytics/intent').set('Cookie', cookie),
      request(app).get('/api/v1/analytics/campaigns').set('Cookie', cookie),
      request(app).get('/api/v1/analytics/activities').set('Cookie', cookie),
    ]);

    expect(ov.status).toBe(200);
    expect(ov.body.data.kpis.totalLeads.value).toBe(0);
    expect(ov.body.data.kpis.newLeads.deltaPercent).toBeNull();
    expect(ov.body.data.kpis.totalCompanies.value).toBe(0);
    expect(ov.body.data.kpis.activeCampaigns.value).toBe(0);

    expect(ld.status).toBe(200);
    expect(ld.body.data.conversion.conversionRateInPeriod).toBeNull();
    expect(ld.body.data.byStatus.every((s) => s.count === 0)).toBe(true);

    expect(intent.status).toBe(200);
    expect(intent.body.data.averageIntentScore).toBeNull();
    expect(intent.body.data.topCompanies).toEqual([]);

    expect(camp.status).toBe(200);
    expect(camp.body.data.summary.targetedCompanies).toBe(0);
    expect(camp.body.data.campaigns).toEqual([]);

    expect(act.status).toBe(200);
    expect(act.body.data.items).toEqual([]);
    expect(act.body.meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 1 });
  });

  it('computes accurate metrics and enforces RBAC + cross-company isolation across roles', async () => {
    const now = new Date();
    const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    const fortyDaysAgo = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);

    const [compRep1, compRep2, compArchived] = await Company.create([
      {
        name: 'Aura Jewels',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'medium',
        owner: repOneUser._id,
        intentScore: 80,
        intentLevel: 'high',
        lastActivityAt: fiveDaysAgo,
      },
      {
        name: 'Zircon Exports',
        industry: 'Manufacturing',
        country: 'India',
        companySize: 'large',
        owner: repTwoUser._id,
        intentScore: 45,
        intentLevel: 'medium',
        lastActivityAt: fiveDaysAgo,
      },
      {
        name: 'Archived Corp',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
        owner: repOneUser._id,
        intentScore: 95,
        intentLevel: 'high',
        isArchived: true,
        archivedAt: now,
      },
    ]);

    const [activeCampaign, draftCampaign] = await Campaign.create([
      {
        name: 'Q2 Diamond ABM',
        channel: 'email',
        status: 'active',
        createdBy: marketingUser._id,
      },
      {
        name: 'Q3 Draft ABM',
        channel: 'linkedin',
        status: 'draft',
        createdBy: marketingUser._id,
      },
    ]);

    await CampaignAccount.create([
      {
        campaign: activeCampaign._id,
        company: compRep1._id,
        enrollmentStatus: 'targeted',
        addedBy: marketingUser._id,
      },
      {
        campaign: activeCampaign._id,
        company: compRep2._id,
        enrollmentStatus: 'engaged',
        addedBy: marketingUser._id,
      },
      {
        campaign: activeCampaign._id,
        company: compArchived._id,
        enrollmentStatus: 'targeted',
        addedBy: marketingUser._id,
      },
    ]);

    // Leads:
    // 1. Rep1, campaign-attributed, converted within 30d
    // 2. Rep1, manual (unattributed), new within 30d
    // 3. Rep2, campaign-attributed, qualified created 40d ago (outside 30d)
    // 4. Archived lead (must be excluded)
    await Lead.create([
      {
        title: 'Aura ERP Deal',
        company: compRep1._id,
        assignedTo: repOneUser._id,
        source: 'campaign',
        campaign: activeCampaign._id,
        status: 'converted',
        convertedAt: fiveDaysAgo,
        createdAt: fiveDaysAgo,
      },
      {
        title: 'Aura Manual Expansion',
        company: compRep1._id,
        assignedTo: repOneUser._id,
        source: 'manual',
        campaign: null,
        status: 'new',
        createdAt: fiveDaysAgo,
      },
      {
        title: 'Zircon Old Campaign Lead',
        company: compRep2._id,
        assignedTo: repTwoUser._id,
        source: 'erp_enquiry',
        campaign: activeCampaign._id,
        status: 'qualified',
        createdAt: fortyDaysAgo,
      },
      {
        title: 'Archived Lead',
        company: compRep1._id,
        assignedTo: repOneUser._id,
        source: 'manual',
        status: 'new',
        isArchived: true,
        archivedAt: now,
        createdAt: fiveDaysAgo,
      },
    ]);

    await Activity.create([
      {
        company: compRep1._id,
        visitorId: '11111111-1111-4111-8111-111111111111',
        sessionId: '22222222-2222-4222-8222-222222222221',
        eventType: 'pricing_visit',
        pointsAwarded: 20,
        idempotencyKey: 'k-rep1-1',
        occurredAt: fiveDaysAgo,
      },
      {
        company: compRep2._id,
        visitorId: '11111111-1111-4111-8111-111111111112',
        sessionId: '22222222-2222-4222-8222-222222222222',
        eventType: 'contact_submission',
        pointsAwarded: 30,
        idempotencyKey: 'k-rep2-1',
        occurredAt: fiveDaysAgo,
        metadata: { contactName: 'Secret Contact', contactEmail: 'secret@zircon.com' },
      },
      {
        company: compArchived._id,
        visitorId: '11111111-1111-4111-8111-111111111113',
        sessionId: '22222222-2222-4222-8222-222222222223',
        eventType: 'homepage_visit',
        pointsAwarded: 5,
        idempotencyKey: 'k-arch-1',
        occurredAt: fiveDaysAgo,
      },
    ]);

    // 1. Sales Manager (global scope, excludes archived)
    const smCookie = authCookieForUser(salesManagerUser);
    const smOverview = await request(app)
      .get('/api/v1/analytics/overview?range=30d')
      .set('Cookie', smCookie);

    expect(smOverview.status).toBe(200);
    expect(smOverview.body.data.kpis.totalLeads.value).toBe(3);
    expect(smOverview.body.data.kpis.newLeads.value).toBe(2);
    expect(smOverview.body.data.kpis.totalCompanies.value).toBe(2);
    expect(smOverview.body.data.kpis.highIntentCompanies.value).toBe(1);
    expect(smOverview.body.data.kpis.activeCampaigns.value).toBe(1);
    expect(smOverview.body.data.kpis.convertedLeads.value).toBe(1);

    const smLeads = await request(app)
      .get('/api/v1/analytics/leads?range=30d')
      .set('Cookie', smCookie);
    expect(smLeads.status).toBe(200);
    expect(smLeads.body.data.conversion.totalLeadsInPeriod).toBe(2);
    expect(smLeads.body.data.conversion.convertedLeadsInPeriod).toBe(1);
    expect(smLeads.body.data.conversion.conversionRateInPeriod).toBe(50);

    // 2. Sales Rep 1 (strictly isolated to compRep1 & repOneUser leads)
    const rep1Cookie = authCookieForUser(repOneUser);
    const [rep1Ov, rep1Intent, rep1Camp, rep1Act] = await Promise.all([
      request(app).get('/api/v1/analytics/overview?range=30d').set('Cookie', rep1Cookie),
      request(app).get('/api/v1/analytics/intent?range=30d').set('Cookie', rep1Cookie),
      request(app).get('/api/v1/analytics/campaigns?range=30d').set('Cookie', rep1Cookie),
      request(app).get('/api/v1/analytics/activities?range=30d').set('Cookie', rep1Cookie),
    ]);

    expect(rep1Ov.body.data.kpis.totalCompanies.value).toBe(1);
    expect(rep1Ov.body.data.kpis.totalLeads.value).toBe(2);
    expect(rep1Intent.body.data.averageIntentScore).toBe(80);
    expect(rep1Intent.body.data.topCompanies.map((c) => c.name)).toEqual(['Aura Jewels']);
    // Rep1 campaign summary only counts Rep1's owned targeted company (1, not 2)
    expect(rep1Camp.body.data.summary.targetedCompanies).toBe(1);
    expect(rep1Camp.body.data.summary.attributedLeads).toBe(1);
    expect(rep1Camp.body.data.summary.activityEvents).toBeUndefined();
    expect(rep1Camp.body.data.campaigns[0].activityEvents).toBeUndefined();
    // Rep1 activities must NOT leak Zircon Exports or Archived Corp
    expect(rep1Act.body.data.items).toHaveLength(1);
    expect(rep1Act.body.data.items[0].company.name).toBe('Aura Jewels');

    // 3. Marketing Manager (all non-archived companies & activities, ONLY campaign-attributed leads)
    const mktCookie = authCookieForUser(marketingUser);
    const [mktOv, mktLeads, mktAct] = await Promise.all([
      request(app).get('/api/v1/analytics/overview?range=30d').set('Cookie', mktCookie),
      request(app).get('/api/v1/analytics/leads?range=30d').set('Cookie', mktCookie),
      request(app).get('/api/v1/analytics/activities?range=30d').set('Cookie', mktCookie),
    ]);
    expect(mktOv.body.data.scope.leadScope).toBe('campaign_attributed_only');
    // Only 2 campaign-attributed leads total (excludes Aura Manual Expansion)
    expect(mktOv.body.data.kpis.totalLeads.value).toBe(2);
    expect(mktOv.body.data.kpis.newLeads.value).toBe(1);
    expect(mktOv.body.data.kpis.totalCompanies.value).toBe(2);
    // Snapshot vs date-range verification:
    // totalLeads (snapshot) = 2 (includes 40d-old Zircon lead), while newLeads (30d) = 1
    expect(mktOv.body.data.kpis.totalLeads.isDateFiltered).toBe(false);
    expect(mktOv.body.data.kpis.newLeads.isDateFiltered).toBe(true);
    // Lead pipeline bySource (30d) must exclude unattributed 'manual' lead
    const mktManualSource = mktLeads.body.data.bySource.find((s) => s.source === 'manual');
    expect(mktManualSource.count).toBe(0);
    expect(mktLeads.body.data.conversion.totalLeadsInPeriod).toBe(1);
    expect(mktLeads.body.data.conversion.convertedLeadsInPeriod).toBe(1);
    expect(mktLeads.body.data.conversion.conversionRateInPeriod).toBe(100);
    // Marketing Manager can read non-archived company activities without PII metadata
    expect(mktAct.body.data.items).toHaveLength(2);
    expect(mktAct.body.data.items[0].metadata).toBeUndefined();
  });

  it('supports this_year (without misleading comparison) and custom date ranges + pagination', async () => {
    const cookie = authCookieForUser(adminUser);

    const comp = await Company.create({
      name: 'Panna Gems',
      industry: 'Jewellery',
      country: 'India',
      companySize: 'small',
      owner: repOneUser._id,
      intentScore: 25,
      intentLevel: 'low',
    });

    const todayStr = new Date().toISOString().slice(0, 10);
    await Activity.create([
      {
        company: comp._id,
        visitorId: '11111111-1111-4111-8111-111111111111',
        sessionId: '22222222-2222-4222-8222-222222222221',
        eventType: 'homepage_visit',
        pointsAwarded: 5,
        idempotencyKey: 'p-1',
        occurredAt: new Date(),
      },
      {
        company: comp._id,
        visitorId: '11111111-1111-4111-8111-111111111111',
        sessionId: '22222222-2222-4222-8222-222222222221',
        eventType: 'product_visit',
        pointsAwarded: 10,
        idempotencyKey: 'p-2',
        occurredAt: new Date(),
      },
      {
        company: comp._id,
        visitorId: '11111111-1111-4111-8111-111111111111',
        sessionId: '22222222-2222-4222-8222-222222222221',
        eventType: 'pricing_visit',
        pointsAwarded: 20,
        idempotencyKey: 'p-3',
        occurredAt: new Date(),
      },
    ]);

    const ytdRes = await request(app)
      .get('/api/v1/analytics/overview?range=this_year')
      .set('Cookie', cookie);
    expect(ytdRes.status).toBe(200);
    expect(ytdRes.body.data.dateRange.comparisonValid).toBe(false);
    expect(ytdRes.body.data.kpis.newLeads.deltaPercent).toBeNull();

    const customActRes = await request(app)
      .get(`/api/v1/analytics/activities?range=custom&startDate=${todayStr}&endDate=${todayStr}&page=2&limit=2`)
      .set('Cookie', cookie);
    expect(customActRes.status).toBe(200);
    expect(customActRes.body.data.items).toHaveLength(1);
    expect(customActRes.body.meta).toEqual({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
  });

  it('rejects invalid date ranges, invalid pagination, unexpected params, and NoSQL operator injection', async () => {
    const cookie = authCookieForUser(adminUser);

    const badRequests = [
      '/api/v1/analytics/overview?range=invalid_range',
      '/api/v1/analytics/overview?range=30d&startDate=2026-01-01',
      '/api/v1/analytics/overview?range=custom&startDate=2026-05-10&endDate=2026-05-01',
      '/api/v1/analytics/overview?range=custom&startDate=2026-02-31&endDate=2026-03-01',
      '/api/v1/analytics/overview?range=custom&startDate=2020-01-01&endDate=2025-01-01',
      '/api/v1/analytics/overview?range=custom&startDate=2099-01-01&endDate=2099-01-10',
      '/api/v1/analytics/overview?range=30d&owner=' + String(repOneUser._id),
      '/api/v1/analytics/overview?range[$ne]=30d',
      '/api/v1/analytics/activities?page=0&limit=10',
      '/api/v1/analytics/activities?page=1&limit=200',
      '/api/v1/analytics/activities?eventType[$gt]=',
    ];

    for (const url of badRequests) {
      const res = await request(app).get(url).set('Cookie', cookie);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });
});
