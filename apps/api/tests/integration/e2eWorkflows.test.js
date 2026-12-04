import crypto from 'node:crypto';
import http from 'node:http';
import { io as createSocketClient } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { Activity } from '../../src/modules/activities/activity.model.js';
import { RefreshToken } from '../../src/modules/auth/refreshToken.model.js';
import { hashPassword } from '../../src/modules/auth/password.utils.js';
import { Campaign } from '../../src/modules/campaigns/campaign.model.js';
import { CampaignAccount } from '../../src/modules/campaigns/campaignAccount.model.js';
import { Company } from '../../src/modules/companies/company.model.js';
import { Contact } from '../../src/modules/contacts/contact.model.js';
import { Lead } from '../../src/modules/leads/lead.model.js';
import { Notification } from '../../src/modules/notifications/notification.model.js';
import { Task } from '../../src/modules/tasks/task.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import { runBootstrapAdmin } from '../../src/scripts/bootstrapAdmin.js';
import {
  SOCKET_IO_PATH,
  initSocketServer,
  setSocketIoInstance,
} from '../../src/socket/socketServer.js';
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
  JWT_ACCESS_SECRET: 'e2e_workflow_jwt_access_secret_min_32_chars',
  CSRF_SECRET: 'e2e_workflow_csrf_secret_minimum_32_chars',
  CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
  AI_PROVIDER: 'fallback',
});

const CRM_ORIGIN = 'http://localhost:5173';
const ERP_ORIGIN = 'http://localhost:5174';
const TEST_PASSWORD = 'MarketPulse#2026!Secure';

function parseSetCookies(setCookieHeaders = []) {
  const map = new Map();
  for (const header of setCookieHeaders) {
    const [pair] = header.split(';');
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) {
      map.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
    }
  }
  return map;
}

async function loginAs(app, email, password = TEST_PASSWORD) {
  const csrfRes = await request(app).get('/api/v1/auth/csrf-token').set('Origin', CRM_ORIGIN);
  const csrfCookies = parseSetCookies(csrfRes.headers['set-cookie']);
  const csrfToken = csrfCookies.get('mp_csrf');

  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', CRM_ORIGIN)
    .set('Cookie', [`mp_csrf=${csrfToken}`])
    .set('X-CSRF-Token', csrfToken)
    .send({ email, password });

  expect(loginRes.status).toBe(200);
  const loginCookies = parseSetCookies(loginRes.headers['set-cookie']);

  return {
    user: loginRes.body.data.user,
    accessToken: loginCookies.get('mp_access_token'),
    refreshToken: loginCookies.get('mp_refresh_token'),
    csrfToken: loginCookies.get('mp_csrf') || csrfToken,
  };
}

function cookieHeader(session) {
  const parts = [];
  if (session.accessToken) parts.push(`mp_access_token=${session.accessToken}`);
  if (session.refreshToken) parts.push(`mp_refresh_token=${session.refreshToken}`);
  if (session.csrfToken) parts.push(`mp_csrf=${session.csrfToken}`);
  return parts.join('; ');
}

describe('End-to-End Workflows Verification (marketpulse_test)', () => {
  let app;
  let httpServer;
  let io;
  let baseUrl;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    assertIsolatedTestDb();

    await Promise.all([
      User.deleteMany({}),
      RefreshToken.deleteMany({}),
      Company.deleteMany({}),
      Contact.deleteMany({}),
      Lead.deleteMany({}),
      Activity.deleteMany({}),
      Campaign.deleteMany({}),
      CampaignAccount.deleteMany({}),
      Task.deleteMany({}),
      Notification.deleteMany({}),
    ]);

    await Promise.all([
      User.syncIndexes(),
      RefreshToken.syncIndexes(),
      Company.syncIndexes(),
      Contact.syncIndexes(),
      Lead.syncIndexes(),
      Activity.syncIndexes(),
      Campaign.syncIndexes(),
      CampaignAccount.syncIndexes(),
      Task.syncIndexes(),
      Notification.syncIndexes(),
    ]);

    app = createApp({ config: testConfig });
    httpServer = http.createServer(app);
    io = initSocketServer(httpServer, { config: testConfig });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
  });

  afterAll(async () => {
    setSocketIoInstance(null);
    if (io) {
      await new Promise((resolve) => io.close(resolve));
    }
    if (httpServer && httpServer.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    assertIsolatedTestDb();
    await Promise.all([
      User.deleteMany({}),
      RefreshToken.deleteMany({}),
      Company.deleteMany({}),
      Contact.deleteMany({}),
      Lead.deleteMany({}),
      Activity.deleteMany({}),
      Campaign.deleteMany({}),
      CampaignAccount.deleteMany({}),
      Task.deleteMany({}),
      Notification.deleteMany({}),
    ]);
    await disconnectTestDb();
  });

  it('executes full B2B lifecycle workflows 1-15 in isolated marketpulse_test DB', async () => {
    // 1. Bootstrap the first Admin
    const boot1 = await runBootstrapAdmin({
      rawEnv: {
        BOOTSTRAP_ADMIN_NAME: 'E2E Admin',
        BOOTSTRAP_ADMIN_EMAIL: 'e2e.admin@marketpulse.test',
        BOOTSTRAP_ADMIN_PASSWORD: TEST_PASSWORD,
      },
    });
    expect(boot1.created).toBe(true);

    const boot2 = await runBootstrapAdmin({
      rawEnv: {
        BOOTSTRAP_ADMIN_NAME: 'Duplicate Admin',
        BOOTSTRAP_ADMIN_EMAIL: 'e2e.admin2@marketpulse.test',
        BOOTSTRAP_ADMIN_PASSWORD: TEST_PASSWORD,
      },
    });
    expect(boot2.created).toBe(false);
    expect(boot2.reason).toBe('ADMIN_ALREADY_EXISTS');

    // 2. Login, session restoration (/auth/me), refresh rotation, and logout
    const adminSession = await loginAs(app, 'e2e.admin@marketpulse.test');
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(adminSession));
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.role).toBe(USER_ROLES.ADMIN);

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(adminSession))
      .set('X-CSRF-Token', adminSession.csrfToken);
    expect(refreshRes.status).toBe(200);
    const rotatedCookies = parseSetCookies(refreshRes.headers['set-cookie']);
    const nextAdminSession = {
      ...adminSession,
      accessToken: rotatedCookies.get('mp_access_token'),
      refreshToken: rotatedCookies.get('mp_refresh_token'),
      csrfToken: rotatedCookies.get('mp_csrf') || adminSession.csrfToken,
    };

    // 3. Create users with each supported role (via User model since /api/v1/users is unimplemented)
    const pwHash = await hashPassword(TEST_PASSWORD);
    const [salesMgr, salesRepA, salesRepB, marketingMgr] = await User.create([
      {
        name: 'E2E Sales Manager',
        email: 'e2e.sm@marketpulse.test',
        passwordHash: pwHash,
        role: USER_ROLES.SALES_MANAGER,
        isActive: true,
      },
      {
        name: 'E2E Sales Rep A',
        email: 'e2e.repa@marketpulse.test',
        passwordHash: pwHash,
        role: USER_ROLES.SALES_REP,
        isActive: true,
      },
      {
        name: 'E2E Sales Rep B',
        email: 'e2e.repb@marketpulse.test',
        passwordHash: pwHash,
        role: USER_ROLES.SALES_REP,
        isActive: true,
      },
      {
        name: 'E2E Marketing Manager',
        email: 'e2e.mm@marketpulse.test',
        passwordHash: pwHash,
        role: USER_ROLES.MARKETING_MANAGER,
        isActive: true,
      },
    ]);

    const smSession = await loginAs(app, salesMgr.email);
    const repASession = await loginAs(app, salesRepA.email);
    const repBSession = await loginAs(app, salesRepB.email);
    const mmSession = await loginAs(app, marketingMgr.email);

    // 4 & 5. Create and manage Companies and Contacts + verify role-specific CRM access
    const createDemoCoRes = await request(app)
      .post('/api/v1/companies')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(smSession))
      .set('X-CSRF-Token', smSession.csrfToken)
      .send({
        name: 'Aura Jewels Pvt Ltd',
        industry: 'Jewellery',
        country: 'India',
        companySize: 'medium',
        status: 'prospect',
        domain: 'aura-jewels.example',
        owner: String(salesRepA._id),
      });
    expect(createDemoCoRes.status).toBe(201);
    const companyA = createDemoCoRes.body.data.company;
    await Company.updateOne({ _id: companyA._id }, { $set: { isDemoAccount: true } });

    const createCoBRes = await request(app)
      .post('/api/v1/companies')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(repBSession))
      .set('X-CSRF-Token', repBSession.csrfToken)
      .send({
        name: 'Crest Manufacturing',
        industry: 'Manufacturing',
        country: 'Germany',
        companySize: 'large',
        status: 'prospect',
        domain: 'crest-mfg.example',
      });
    expect(createCoBRes.status).toBe(201);
    const companyB = createCoBRes.body.data.company;

    // Rep A cannot read Rep B's company (404 notFoundOnDeny)
    const repAReadB = await request(app)
      .get(`/api/v1/companies/${companyB._id}`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(repASession));
    expect(repAReadB.status).toBe(404);

    // Marketing Manager cannot create a company (403)
    const mmCreateCo = await request(app)
      .post('/api/v1/companies')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(mmSession))
      .set('X-CSRF-Token', mmSession.csrfToken)
      .send({
        name: 'Blocked Co',
        industry: 'Retail',
        country: 'India',
        companySize: 'small',
      });
    expect(mmCreateCo.status).toBe(403);

    // Create Contact for Company A
    const contactRes = await request(app)
      .post('/api/v1/contacts')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(repASession))
      .set('X-CSRF-Token', repASession.csrfToken)
      .send({
        company: companyA._id,
        firstName: 'Priya',
        lastName: 'Shah',
        email: 'priya@aura-jewels.example',
        jobTitle: 'VP Operations',
        isPrimary: true,
      });
    expect(contactRes.status).toBe(201);

    // 6. Create and manage Leads (7-stage transitions)
    const createLeadRes = await request(app)
      .post('/api/v1/leads')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(repASession))
      .set('X-CSRF-Token', repASession.csrfToken)
      .send({
        title: 'Aura ERP Suite Rollout',
        company: companyA._id,
        source: 'manual',
        estimatedValue: 45000,
      });
    expect(createLeadRes.status).toBe(201);
    const leadA = createLeadRes.body.data.lead;

    const transitionRes = await request(app)
      .patch(`/api/v1/leads/${leadA._id}/status`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(repASession))
      .set('X-CSRF-Token', repASession.csrfToken)
      .send({ status: 'qualified' });
    expect(transitionRes.status).toBe(200);
    expect(transitionRes.body.data.lead.status).toBe('qualified');

    // 7, 8, 10. Submit ERP enquiries, verify corporate-domain matching, unverified status, and intent scores
    const visitorId = crypto.randomUUID();
    const session1 = crypto.randomUUID();
    const session2 = crypto.randomUUID();

    const pricingRes = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId,
        sessionId: session1,
        eventType: 'pricing_visit',
        idempotencyKey: `${visitorId}:${companyA._id}:${session1}:pricing_visit`,
        demoCompanyId: companyA._id,
        metadata: { pageTitle: 'Pricing' },
      });
    expect(pricingRes.status).toBe(201);
    expect(pricingRes.body.data.intentScore).toBe(20);

    // Second session triggers repeated_visit (+10) + brochure_download (+15) + contact_submission (+30) = 20+10+15+30 = 75 (high)
    const brochureRes = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId,
        sessionId: session2,
        eventType: 'brochure_download',
        idempotencyKey: crypto.randomUUID(),
        demoCompanyId: companyA._id,
        metadata: { brochureName: 'NexusERP_2026.pdf' },
      });
    expect(brochureRes.status).toBe(201);
    expect(brochureRes.body.data.intentScore).toBe(45);

    // Corporate domain matching without demoCompanyId -> isVerifiedCompany: false
    const corpEnquiryRes = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: crypto.randomUUID(),
        sessionId: crypto.randomUUID(),
        eventType: 'contact_submission',
        idempotencyKey: crypto.randomUUID(),
        metadata: {
          contactName: 'Rohan Desai',
          contactEmail: 'rohan@aura-jewels.example',
          companyName: 'Aura Jewels',
          enquirySubject: 'Warehouse Demo',
        },
      });
    expect(corpEnquiryRes.status).toBe(201);
    expect(corpEnquiryRes.body.data.isVerifiedCompany).toBe(false);
    expect(corpEnquiryRes.body.data.companyId).toBe(String(companyA._id));
    expect(corpEnquiryRes.body.data.intentScore).toBe(75);
    expect(corpEnquiryRes.body.data.intentLevel).toBe('high');

    // Consumer domain without demoCompanyId -> unverified lead with company: null
    const unverifiedRes = await request(app)
      .post('/api/v1/activities/ingest')
      .set('Origin', ERP_ORIGIN)
      .send({
        visitorId: crypto.randomUUID(),
        sessionId: crypto.randomUUID(),
        eventType: 'contact_submission',
        idempotencyKey: crypto.randomUUID(),
        metadata: {
          contactName: 'Unknown Buyer',
          contactEmail: 'buyer@gmail.com',
          companyName: 'Mystery Gems',
        },
      });
    expect(unverifiedRes.status).toBe(201);
    expect(unverifiedRes.body.data.isVerifiedCompany).toBe(false);
    expect(unverifiedRes.body.data.companyId).toBeNull();

    // 9. Create Campaign & Manual Campaign Attribution
    const campRes = await request(app)
      .post('/api/v1/campaigns')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(mmSession))
      .set('X-CSRF-Token', mmSession.csrfToken)
      .send({
        name: 'Q2 Jewellery ABM',
        channel: 'multi_channel',
        audienceCriteria: { industry: 'Jewellery', minIntentScore: 50 },
      });
    expect(campRes.status).toBe(201);
    const campaign = campRes.body.data.campaign;

    const activateCampRes = await request(app)
      .patch(`/api/v1/campaigns/${campaign._id}/status`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(mmSession))
      .set('X-CSRF-Token', mmSession.csrfToken)
      .send({ status: 'active' });
    expect(activateCampRes.status).toBe(200);

    const enrollRes = await request(app)
      .post(`/api/v1/campaigns/${campaign._id}/accounts`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(mmSession))
      .set('X-CSRF-Token', mmSession.csrfToken)
      .send({ applyCriteria: true });
    expect(enrollRes.status).toBe(200);
    expect(enrollRes.body.data.enrollment.enrolledCount).toBe(1);

    const attrRes = await request(app)
      .patch(`/api/v1/leads/${corpEnquiryRes.body.data.lead._id}/campaign`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(mmSession))
      .set('X-CSRF-Token', mmSession.csrfToken)
      .send({ campaign: campaign._id });
    expect(attrRes.status).toBe(200);
    expect(String(attrRes.body.data.lead.campaign)).toBe(String(campaign._id));

    // 11. Verify Analytics metrics and filters
    const analyticsOverview = await request(app)
      .get('/api/v1/analytics/overview?range=30d')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(smSession));
    expect(analyticsOverview.status).toBe(200);
    expect(analyticsOverview.body.data.kpis.highIntentCompanies.value).toBe(1);

    // 12 & 13. Tasks + Notifications + Socket.IO room isolation
    const repASocket = await new Promise((resolve, reject) => {
      const socket = createSocketClient(baseUrl, {
        path: SOCKET_IO_PATH,
        transports: ['polling'],
        extraHeaders: { Origin: CRM_ORIGIN, Cookie: cookieHeader(repASession) },
        reconnection: false,
      });
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });

    const repBSocket = await new Promise((resolve, reject) => {
      const socket = createSocketClient(baseUrl, {
        path: SOCKET_IO_PATH,
        transports: ['polling'],
        extraHeaders: { Origin: CRM_ORIGIN, Cookie: cookieHeader(repBSession) },
        reconnection: false,
      });
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });

    const repAEvents = [];
    const repBEvents = [];
    repASocket.on('notification:new', (evt) => repAEvents.push(evt));
    repBSocket.on('notification:new', (evt) => repBEvents.push(evt));

    // Reassigning Lead B/A or creating task
    const taskRes = await request(app)
      .post('/api/v1/tasks')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(smSession))
      .set('X-CSRF-Token', smSession.csrfToken)
      .send({
        title: 'Call Aura Jewels VP Ops',
        assignedTo: String(salesRepA._id),
        company: companyA._id,
        lead: leadA._id,
        dueDate: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        priority: 'high',
      });
    expect(taskRes.status).toBe(201);
    const task = taskRes.body.data.task;

    // Marketing Manager denied Tasks (403)
    const mmTaskRes = await request(app)
      .get('/api/v1/tasks')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(mmSession));
    expect(mmTaskRes.status).toBe(403);

    const completeTaskRes = await request(app)
      .patch(`/api/v1/tasks/${task._id}/complete`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(repASession))
      .set('X-CSRF-Token', repASession.csrfToken);
    expect(completeTaskRes.status).toBe(200);
    expect(completeTaskRes.body.data.task.status).toBe('completed');

    // Trigger lead_assigned notification to Rep A only and verify Socket.IO isolation
    await request(app)
      .patch(`/api/v1/leads/${unverifiedRes.body.data.lead._id}`)
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(smSession))
      .set('X-CSRF-Token', smSession.csrfToken)
      .send({ assignedTo: String(salesRepA._id) });

    await new Promise((r) => setTimeout(r, 150));
    expect(repAEvents.length).toBeGreaterThanOrEqual(1);
    expect(repBEvents.length).toBe(0);

    repASocket.disconnect();
    repBSocket.disconnect();

    // 14 & 15. AI text queries, tool execution, and role restrictions
    const aiRepARes = await request(app)
      .post('/api/v1/ai/query')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(repASession))
      .set('X-CSRF-Token', repASession.csrfToken)
      .send({ question: 'Which jewellery companies should I contact today and what tasks are due?' });
    expect(aiRepARes.status).toBe(200);
    expect(aiRepARes.body.data.toolsUsed).toContain('getHighIntentCompanies');
    expect(aiRepARes.body.data.toolsUsed).toContain('getUpcomingTasks');
    expect(aiRepARes.body.data.answer).toContain('Aura Jewels Pvt Ltd');
    expect(aiRepARes.body.data.answer).not.toContain('Crest Manufacturing');

    const aiMmRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(mmSession))
      .set('X-CSRF-Token', mmSession.csrfToken)
      .send({ question: 'Show my upcoming tasks and high intent companies' });
    expect(aiMmRes.status).toBe(200);
    expect(aiMmRes.body.data.toolsUsed).not.toContain('getUpcomingTasks');

    // Logout Admin
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', CRM_ORIGIN)
      .set('Cookie', cookieHeader(nextAdminSession))
      .set('X-CSRF-Token', nextAdminSession.csrfToken);
    expect(logoutRes.status).toBe(204);
  }, 30000);
});
