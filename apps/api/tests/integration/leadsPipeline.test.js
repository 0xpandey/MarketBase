import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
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
  JWT_ACCESS_SECRET: 'leads_integration_jwt_secret_minimum_32_characters',
  CSRF_SECRET: 'leads_integration_csrf_secret_minimum_32_characters',
  CORS_ORIGINS: 'http://localhost:5173',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
});

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'TestPassword123!';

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
    user: {
      id: String(userDoc._id),
      _id: String(userDoc._id),
      role: userDoc.role,
      name: userDoc.name,
      email: userDoc.email,
    },
    cookieHeader: `mp_access_token=${accessToken}; mp_csrf=${csrfToken}`,
    csrfToken,
  };
}

describe('Leads Pipeline API (HTTP + MongoDB integration)', () => {
  let app;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Lead.syncIndexes();
    app = createApp({ config: testConfig });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([
      User.deleteMany({}),
      Lead.deleteMany({}),
      mongoose.connection.collection('companies').deleteMany({}),
      mongoose.connection.collection('contacts').deleteMany({}),
      mongoose.connection.collection('campaigns').deleteMany({}),
      mongoose.connection.collection('campaignaccounts').deleteMany({}),
    ]);
  });

  async function seedActorsAndEntities() {
    const passwordHash = '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234';
    const [adminDoc, managerDoc, repADoc, repBDoc, mktDoc] = await User.create([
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

    const companyAId = new mongoose.Types.ObjectId();
    const companyBId = new mongoose.Types.ObjectId();
    const archivedCompanyId = new mongoose.Types.ObjectId();

    await mongoose.connection.collection('companies').insertMany([
      {
        _id: companyAId,
        name: 'Aura Jewels Pvt Ltd',
        domain: 'aurajewels.com',
        owner: repADoc._id,
        isArchived: false,
      },
      {
        _id: companyBId,
        name: 'Kiran Diamonds',
        domain: 'kirandiamonds.com',
        owner: repBDoc._id,
        isArchived: false,
      },
      {
        _id: archivedCompanyId,
        name: 'Old Archived Co',
        domain: 'old.com',
        owner: repADoc._id,
        isArchived: true,
      },
    ]);

    const contactAId = new mongoose.Types.ObjectId();
    const contactBId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('contacts').insertMany([
      {
        _id: contactAId,
        company: companyAId,
        firstName: 'Rohan',
        lastName: 'Mehta',
        email: 'rohan@aurajewels.com',
        owner: repADoc._id,
        isArchived: false,
      },
      {
        _id: contactBId,
        company: companyBId,
        firstName: 'Priya',
        lastName: 'Shah',
        email: 'priya@kirandiamonds.com',
        owner: repBDoc._id,
        isArchived: false,
      },
    ]);

    const campaignId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('campaigns').insertOne({
      _id: campaignId,
      name: 'Q2 Jewellery India ABM',
      channel: 'multi_channel',
      status: 'active',
      createdBy: mktDoc._id,
    });

    await mongoose.connection.collection('campaignaccounts').insertOne({
      campaign: campaignId,
      company: companyAId,
      enrollmentStatus: 'engaged',
      addedBy: mktDoc._id,
      addedAt: new Date(),
    });

    const [admin, mgr, repA, repB, mkt] = await Promise.all([
      authSessionForUser(app, adminDoc),
      authSessionForUser(app, managerDoc),
      authSessionForUser(app, repADoc),
      authSessionForUser(app, repBDoc),
      authSessionForUser(app, mktDoc),
    ]);

    return {
      admin,
      mgr,
      repA,
      repB,
      mkt,
      companyAId: String(companyAId),
      companyBId: String(companyBId),
      archivedCompanyId: String(archivedCompanyId),
      contactAId: String(contactAId),
      contactBId: String(contactBId),
      campaignId: String(campaignId),
    };
  }

  it('creates leads with role-specific rules and validates company/contact relationships', async () => {
    const s = await seedActorsAndEntities();

    // Rep A creates lead on owned Company A with matching Contact A
    const repCreateRes = await request(app)
      .post('/api/v1/leads')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        title: 'ERP Suite Rollout',
        company: s.companyAId,
        contact: s.contactAId,
        source: 'manual',
        estimatedValue: 45000,
        notes: 'Initial discovery scheduled.',
      });

    expect(repCreateRes.status).toBe(201);
    expect(repCreateRes.body.data.lead.status).toBe('new');
    expect(repCreateRes.body.data.lead.assignedTo).toBe(s.repA.user.id);
    expect(repCreateRes.body.data.lead.companySummary.name).toBe('Aura Jewels Pvt Ltd');

    // Rep A cannot create a lead for Company B (owned by Rep B) -> 403
    const repOtherCompany = await request(app)
      .post('/api/v1/leads')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        title: 'Unauthorized Company Lead',
        company: s.companyBId,
        source: 'manual',
      });
    expect(repOtherCompany.status).toBe(403);

    // Rep A cannot assign lead to Rep B -> 403
    const repAssignOther = await request(app)
      .post('/api/v1/leads')
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({
        title: 'Escalation Attempt',
        company: s.companyAId,
        assignedTo: s.repB.user.id,
        source: 'manual',
      });
    expect(repAssignOther.status).toBe(403);

    // Cross-company contact relationship mismatch -> 400
    const mismatchContact = await request(app)
      .post('/api/v1/leads')
      .set('Origin', ORIGIN)
      .set('Cookie', s.mgr.cookieHeader)
      .set('X-CSRF-Token', s.mgr.csrfToken)
      .send({
        title: 'Mismatched Contact',
        company: s.companyAId,
        contact: s.contactBId,
        assignedTo: s.repA.user.id,
        source: 'manual',
      });
    expect(mismatchContact.status).toBe(400);

    // Archived company -> 404
    const archivedCompanyRes = await request(app)
      .post('/api/v1/leads')
      .set('Origin', ORIGIN)
      .set('Cookie', s.mgr.cookieHeader)
      .set('X-CSRF-Token', s.mgr.csrfToken)
      .send({
        title: 'Archived Co Lead',
        company: s.archivedCompanyId,
        assignedTo: s.repA.user.id,
      });
    expect(archivedCompanyRes.status).toBe(404);

    // Status injection on creation is rejected with 400
    const statusInjection = await request(app)
      .post('/api/v1/leads')
      .set('Origin', ORIGIN)
      .set('Cookie', s.mgr.cookieHeader)
      .set('X-CSRF-Token', s.mgr.csrfToken)
      .send({
        title: 'Injected Status',
        company: s.companyAId,
        status: 'converted',
      });
    expect(statusInjection.status).toBe(400);

    // Marketing Manager can create campaign-attributed lead, but not non-campaign lead
    const mktNoCampaign = await request(app)
      .post('/api/v1/leads')
      .set('Origin', ORIGIN)
      .set('Cookie', s.mkt.cookieHeader)
      .set('X-CSRF-Token', s.mkt.csrfToken)
      .send({
        title: 'Manual Mkt Lead',
        company: s.companyAId,
      });
    expect(mktNoCampaign.status).toBe(400);

    const mktValid = await request(app)
      .post('/api/v1/leads')
      .set('Origin', ORIGIN)
      .set('Cookie', s.mkt.cookieHeader)
      .set('X-CSRF-Token', s.mkt.csrfToken)
      .send({
        title: 'ABM Webinar Lead',
        company: s.companyAId,
        campaign: s.campaignId,
        assignedTo: s.repA.user.id,
        estimatedValue: 25000,
      });
    expect(mktValid.status).toBe(201);
    expect(mktValid.body.data.lead.source).toBe('campaign');
  });

  it('enforces RBAC list scoping, search, filters, sorting, and pagination', async () => {
    const s = await seedActorsAndEntities();

    await Lead.create([
      {
        title: 'Alpha Jewellery Suite',
        company: s.companyAId,
        assignedTo: s.repA.user.id,
        source: 'manual',
        status: 'new',
        estimatedValue: 10000,
      },
      {
        title: 'Beta Campaign Deal',
        company: s.companyAId,
        assignedTo: s.repA.user.id,
        campaign: s.campaignId,
        source: 'campaign',
        status: 'qualified',
        estimatedValue: 60000,
      },
      {
        title: 'Gamma Kiran Deal',
        company: s.companyBId,
        assignedTo: s.repB.user.id,
        source: 'outbound',
        status: 'proposal',
        estimatedValue: 30000,
      },
      {
        title: 'Warehouse Demo Req',
        company: null,
        isVerifiedCompany: false,
        enquiryCompanyName: 'Apex Gems Co.',
        assignedTo: s.mgr.user.id,
        source: 'erp_enquiry',
        status: 'new',
        estimatedValue: 0,
      },
    ]);

    // Sales Manager sees all 4 leads
    const mgrList = await request(app)
      .get('/api/v1/leads?sort=-estimatedValue&page=1&limit=2')
      .set('Cookie', s.mgr.cookieHeader);
    expect(mgrList.status).toBe(200);
    expect(mgrList.body.meta).toEqual({ page: 1, limit: 2, total: 4, totalPages: 2 });
    expect(mgrList.body.data.leads.map((l) => l.title)).toEqual([
      'Beta Campaign Deal',
      'Gamma Kiran Deal',
    ]);
    expect(mgrList.body.data.stageCounts.new).toBe(2);
    expect(mgrList.body.data.stageCounts.qualified).toBe(1);

    // Rep A sees only their 2 assigned leads
    const repAList = await request(app)
      .get('/api/v1/leads')
      .set('Cookie', s.repA.cookieHeader);
    expect(repAList.status).toBe(200);
    expect(repAList.body.meta.total).toBe(2);

    // Marketing Manager sees only campaign-attributed lead (1)
    const mktList = await request(app)
      .get('/api/v1/leads')
      .set('Cookie', s.mkt.cookieHeader);
    expect(mktList.status).toBe(200);
    expect(mktList.body.meta.total).toBe(1);
    expect(mktList.body.data.leads[0].title).toBe('Beta Campaign Deal');

    // Search by unverified enquiryCompanyName & unverifiedOnly filter
    const unverifiedSearch = await request(app)
      .get('/api/v1/leads?search=Apex%20Gems&unverifiedOnly=true')
      .set('Cookie', s.mgr.cookieHeader);
    expect(unverifiedSearch.status).toBe(200);
    expect(unverifiedSearch.body.meta.total).toBe(1);
    expect(unverifiedSearch.body.data.leads[0].title).toBe('Warehouse Demo Req');
  });

  it('enforces canonical 7-stage transitions, lostReason, terminal states, and CampaignAccounts sync', async () => {
    const s = await seedActorsAndEntities();

    const lead = await Lead.create({
      title: 'Pipeline Progression Deal',
      company: s.companyAId,
      assignedTo: s.repA.user.id,
      campaign: s.campaignId,
      source: 'campaign',
      status: 'new',
      estimatedValue: 80000,
    });
    const leadId = String(lead._id);

    // Invalid jump: new -> proposal (422)
    const invalidJump = await request(app)
      .patch(`/api/v1/leads/${leadId}/status`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({ status: 'proposal' });
    expect(invalidJump.status).toBe(422);
    expect(invalidJump.body.error.code).toBe('INVALID_STAGE_TRANSITION');

    // Marketing Manager cannot mutate pipeline stage (403)
    const mktTransition = await request(app)
      .patch(`/api/v1/leads/${leadId}/status`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.mkt.cookieHeader)
      .set('X-CSRF-Token', s.mkt.csrfToken)
      .send({ status: 'contacted' });
    expect(mktTransition.status).toBe(403);

    // Rep B cannot mutate Rep A's lead (404 anti-enumeration)
    const repBTransition = await request(app)
      .patch(`/api/v1/leads/${leadId}/status`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repB.cookieHeader)
      .set('X-CSRF-Token', s.repB.csrfToken)
      .send({ status: 'contacted' });
    expect(repBTransition.status).toBe(404);

    // Valid progression: new -> qualified -> proposal -> negotiation -> converted
    for (const nextStage of ['qualified', 'proposal', 'negotiation', 'converted']) {
      const res = await request(app)
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Origin', ORIGIN)
        .set('Cookie', s.repA.cookieHeader)
        .set('X-CSRF-Token', s.repA.csrfToken)
        .send({ status: nextStage });
      expect(res.status).toBe(200);
      expect(res.body.data.lead.status).toBe(nextStage);
    }

    const convertedLead = await Lead.findById(leadId);
    expect(convertedLead.convertedAt).toBeTruthy();

    // CampaignAccounts enrollmentStatus updated transactionally to 'converted'
    const campAcct = await mongoose.connection
      .collection('campaignaccounts')
      .findOne({ campaign: new mongoose.Types.ObjectId(s.campaignId) });
    expect(campAcct.enrollmentStatus).toBe('converted');

    // Terminal state: converted -> qualified (422)
    const fromTerminal = await request(app)
      .patch(`/api/v1/leads/${leadId}/status`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.mgr.cookieHeader)
      .set('X-CSRF-Token', s.mgr.csrfToken)
      .send({ status: 'qualified' });
    expect(fromTerminal.status).toBe(422);

    // Lost transition requires lostReason
    const lostLead = await Lead.create({
      title: 'Lost Candidate',
      company: s.companyAId,
      assignedTo: s.repA.user.id,
      source: 'manual',
      status: 'new',
    });
    const lostNoReason = await request(app)
      .patch(`/api/v1/leads/${lostLead._id}/status`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({ status: 'lost' });
    expect(lostNoReason.status).toBe(400);

    const lostOk = await request(app)
      .patch(`/api/v1/leads/${lostLead._id}/status`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({ status: 'lost', lostReason: 'Selected competitor ERP' });
    expect(lostOk.status).toBe(200);
    expect(lostOk.body.data.lead.lostReason).toBe('Selected competitor ERP');
  });

  it('enforces update, reassignment, and archive permissions', async () => {
    const s = await seedActorsAndEntities();

    const lead = await Lead.create({
      title: 'Initial Title',
      company: s.companyAId,
      assignedTo: s.repA.user.id,
      source: 'manual',
      status: 'new',
      estimatedValue: 15000,
    });
    const leadId = String(lead._id);

    // Rep A cannot update status via PATCH /leads/:id -> 400
    const statusViaPatch = await request(app)
      .patch(`/api/v1/leads/${leadId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({ status: 'contacted' });
    expect(statusViaPatch.status).toBe(400);

    // Rep A cannot reassign lead to Rep B -> 403
    const repReassign = await request(app)
      .patch(`/api/v1/leads/${leadId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repA.cookieHeader)
      .set('X-CSRF-Token', s.repA.csrfToken)
      .send({ assignedTo: s.repB.user.id });
    expect(repReassign.status).toBe(403);

    // Sales Manager can reassign lead to Rep B
    const mgrReassign = await request(app)
      .patch(`/api/v1/leads/${leadId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.mgr.cookieHeader)
      .set('X-CSRF-Token', s.mgr.csrfToken)
      .send({ assignedTo: s.repB.user.id, estimatedValue: 22000 });
    expect(mgrReassign.status).toBe(200);
    expect(mgrReassign.body.data.lead.assignedTo).toBe(s.repB.user.id);
    expect(mgrReassign.body.data.lead.estimatedValue).toBe(22000);

    // Rep B cannot archive -> 403
    const repArchive = await request(app)
      .delete(`/api/v1/leads/${leadId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.repB.cookieHeader)
      .set('X-CSRF-Token', s.repB.csrfToken);
    expect(repArchive.status).toBe(403);

    // Admin archives lead -> 200, hidden from default list, cannot mutate after archival
    const adminArchive = await request(app)
      .delete(`/api/v1/leads/${leadId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.admin.cookieHeader)
      .set('X-CSRF-Token', s.admin.csrfToken);
    expect(adminArchive.status).toBe(200);
    expect(adminArchive.body.data.lead.isArchived).toBe(true);

    const listAfterArchive = await request(app)
      .get('/api/v1/leads')
      .set('Cookie', s.admin.cookieHeader);
    expect(listAfterArchive.body.meta.total).toBe(0);

    const mutateArchived = await request(app)
      .patch(`/api/v1/leads/${leadId}/status`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.admin.cookieHeader)
      .set('X-CSRF-Token', s.admin.csrfToken)
      .send({ status: 'contacted' });
    expect(mutateArchived.status).toBe(422);
  });
});
