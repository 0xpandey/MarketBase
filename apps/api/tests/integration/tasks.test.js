import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { Company } from '../../src/modules/companies/company.model.js';
import { Lead } from '../../src/modules/leads/lead.model.js';
import { Task } from '../../src/modules/tasks/task.model.js';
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
  JWT_ACCESS_SECRET: 'tasks_integration_jwt_secret_minimum_32_characters',
  CSRF_SECRET: 'tasks_integration_csrf_secret_minimum_32_characters',
  CORS_ORIGINS: 'http://localhost:5173',
  AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
});

const ORIGIN = 'http://localhost:5173';
const PASSWORD_HASH = '$2b$12$abcdefghijklmnopqrstuvwxyz0123456789012345678901234';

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

describe('Tasks API (HTTP + MongoDB integration)', () => {
  let app;
  let adminUser;
  let managerUser;
  let repA;
  let repB;
  let marketingUser;
  let companyA;
  let companyB;
  let leadA;
  let leadB;

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Task.syncIndexes();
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
      Lead.deleteMany({}),
      Task.deleteMany({}),
    ]);

    [adminUser, managerUser, repA, repB, marketingUser] = await User.create([
      { name: 'Admin', email: 'admin@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.ADMIN, isActive: true },
      { name: 'Manager', email: 'mgr@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.SALES_MANAGER, isActive: true },
      { name: 'Rep A', email: 'repa@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.SALES_REP, isActive: true },
      { name: 'Rep B', email: 'repb@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.SALES_REP, isActive: true },
      { name: 'Mkt', email: 'mkt@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.MARKETING_MANAGER, isActive: true },
    ]);

    [companyA, companyB] = await Company.create([
      { name: 'Alpha Gems', industry: 'Jewellery', country: 'India', companySize: 'medium', owner: repA._id },
      { name: 'Beta Jewels', industry: 'Jewellery', country: 'UAE', companySize: 'large', owner: repB._id },
    ]);

    [leadA, leadB] = await Lead.create([
      { title: 'Alpha ERP Deal', company: companyA._id, assignedTo: repA._id, source: 'manual' },
      { title: 'Beta ERP Deal', company: companyB._id, assignedTo: repB._id, source: 'manual' },
    ]);
  });

  it('rejects unauthenticated requests and malformed ObjectIds', async () => {
    const unauth = await request(app).get('/api/v1/tasks');
    expect(unauth.status).toBe(401);

    const session = await authSessionForUser(app, repA);
    const badId = await request(app)
      .get('/api/v1/tasks/not-an-object-id')
      .set('Cookie', session.cookieHeader);
    expect(badId.status).toBe(400);
  });

  it('validates required company/lead, rejects unexpected fields, and prevents cross-company lead injection', async () => {
    const session = await authSessionForUser(app, managerUser);
    const dueDate = new Date(Date.now() + 48 * 3600_000).toISOString();

    const missingLink = await request(app)
      .post('/api/v1/tasks')
      .set('Origin', ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({ title: 'Call buyer', dueDate });
    expect(missingLink.status).toBe(400);

    const unexpectedField = await request(app)
      .post('/api/v1/tasks')
      .set('Origin', ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({ title: 'Call buyer', company: String(companyA._id), dueDate, createdBy: String(repB._id) });
    expect(unexpectedField.status).toBe(400);

    const mismatch = await request(app)
      .post('/api/v1/tasks')
      .set('Origin', ORIGIN)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send({
        title: 'Mismatched task',
        company: String(companyA._id),
        lead: String(leadB._id),
        dueDate,
      });
    expect(mismatch.status).toBe(400);
  });

  it('enforces RBAC & object-level access across all 4 roles', async () => {
    const repASession = await authSessionForUser(app, repA);
    const repBSession = await authSessionForUser(app, repB);
    const mktSession = await authSessionForUser(app, marketingUser);
    const mgrSession = await authSessionForUser(app, managerUser);
    const adminSession = await authSessionForUser(app, adminUser);
    const dueDate = new Date(Date.now() + 12 * 3600_000).toISOString();

    // Sales Rep cannot link to another rep's company
    const crossCompany = await request(app)
      .post('/api/v1/tasks')
      .set('Origin', ORIGIN)
      .set('Cookie', repASession.cookieHeader)
      .set('X-CSRF-Token', repASession.csrfToken)
      .send({ title: 'Sneaky task', company: String(companyB._id), dueDate });
    expect(crossCompany.status).toBe(403);

    // Sales Rep cannot assign to another user
    const crossAssign = await request(app)
      .post('/api/v1/tasks')
      .set('Origin', ORIGIN)
      .set('Cookie', repASession.cookieHeader)
      .set('X-CSRF-Token', repASession.csrfToken)
      .send({ title: 'Assign other', company: String(companyA._id), assignedTo: String(repB._id), dueDate });
    expect(crossAssign.status).toBe(403);

    // Sales Rep creates own task
    const created = await request(app)
      .post('/api/v1/tasks')
      .set('Origin', ORIGIN)
      .set('Cookie', repASession.cookieHeader)
      .set('X-CSRF-Token', repASession.csrfToken)
      .send({ title: 'Follow up Alpha', company: String(companyA._id), lead: String(leadA._id), dueDate, priority: 'high' });
    expect(created.status).toBe(201);
    const taskId = created.body.data.task._id;

    // Rep B cannot read, update, complete, or delete Rep A's task
    const repBGet = await request(app)
      .get(`/api/v1/tasks/${taskId}`)
      .set('Cookie', repBSession.cookieHeader);
    expect(repBGet.status).toBe(404);

    const repBPatch = await request(app)
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', repBSession.cookieHeader)
      .set('X-CSRF-Token', repBSession.csrfToken)
      .send({ title: 'Tampered' });
    expect(repBPatch.status).toBe(404);

    const repBComplete = await request(app)
      .patch(`/api/v1/tasks/${taskId}/complete`)
      .set('Origin', ORIGIN)
      .set('Cookie', repBSession.cookieHeader)
      .set('X-CSRF-Token', repBSession.csrfToken)
      .send({});
    expect(repBComplete.status).toBe(404);

    const repBDelete = await request(app)
      .delete(`/api/v1/tasks/${taskId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', repBSession.cookieHeader)
      .set('X-CSRF-Token', repBSession.csrfToken);
    expect(repBDelete.status).toBe(404);

    // Rep A cannot update their own task to point to Rep B's company
    const repACrossUpdate = await request(app)
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', repASession.cookieHeader)
      .set('X-CSRF-Token', repASession.csrfToken)
      .send({ company: String(companyB._id) });
    expect(repACrossUpdate.status).toBe(403);

    // Marketing Manager receives 403 for EVERY task operation (no sales-task access)
    const mktList = await request(app)
      .get('/api/v1/tasks')
      .set('Cookie', mktSession.cookieHeader);
    expect(mktList.status).toBe(403);

    const mktGet = await request(app)
      .get(`/api/v1/tasks/${taskId}`)
      .set('Cookie', mktSession.cookieHeader);
    expect(mktGet.status).toBe(403);

    const mktCreate = await request(app)
      .post('/api/v1/tasks')
      .set('Origin', ORIGIN)
      .set('Cookie', mktSession.cookieHeader)
      .set('X-CSRF-Token', mktSession.csrfToken)
      .send({ title: 'Mkt task', company: String(companyA._id), dueDate });
    expect(mktCreate.status).toBe(403);

    const mktPatch = await request(app)
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', mktSession.cookieHeader)
      .set('X-CSRF-Token', mktSession.csrfToken)
      .send({ title: 'Mkt edit' });
    expect(mktPatch.status).toBe(403);

    const mktComplete = await request(app)
      .patch(`/api/v1/tasks/${taskId}/complete`)
      .set('Origin', ORIGIN)
      .set('Cookie', mktSession.cookieHeader)
      .set('X-CSRF-Token', mktSession.csrfToken)
      .send({});
    expect(mktComplete.status).toBe(403);

    const mktDelete = await request(app)
      .delete(`/api/v1/tasks/${taskId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', mktSession.cookieHeader)
      .set('X-CSRF-Token', mktSession.csrfToken);
    expect(mktDelete.status).toBe(403);

    // Sales Manager and Admin can read and update the task
    const mgrGet = await request(app)
      .get(`/api/v1/tasks/${taskId}`)
      .set('Cookie', mgrSession.cookieHeader);
    expect(mgrGet.status).toBe(200);

    const adminComplete = await request(app)
      .patch(`/api/v1/tasks/${taskId}/complete`)
      .set('Origin', ORIGIN)
      .set('Cookie', adminSession.cookieHeader)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({});
    expect(adminComplete.status).toBe(200);
    expect(adminComplete.body.data.task.status).toBe('completed');
    expect(adminComplete.body.data.task.isOverdue).toBe(false);
  });

  it('supports dynamic overdue and dueSoon filtering and excludes completed tasks', async () => {
    const mgrSession = await authSessionForUser(app, managerUser);
    const now = Date.now();

    await Task.create([
      {
        title: 'Overdue Task',
        company: companyA._id,
        assignedTo: repA._id,
        createdBy: managerUser._id,
        dueDate: new Date(now - 2 * 3600_000),
        status: 'pending',
      },
      {
        title: 'Due Soon Task',
        company: companyA._id,
        assignedTo: repA._id,
        createdBy: managerUser._id,
        dueDate: new Date(now + 4 * 3600_000),
        status: 'in_progress',
      },
      {
        title: 'Completed Past Task',
        company: companyA._id,
        assignedTo: repA._id,
        createdBy: managerUser._id,
        dueDate: new Date(now - 5 * 3600_000),
        status: 'completed',
        completedAt: new Date(now - 6 * 3600_000),
      },
    ]);

    const overdueRes = await request(app)
      .get('/api/v1/tasks?overdue=true')
      .set('Cookie', mgrSession.cookieHeader);
    expect(overdueRes.status).toBe(200);
    expect(overdueRes.body.data.tasks.map((t) => t.title)).toEqual(['Overdue Task']);
    expect(overdueRes.body.data.tasks[0].isOverdue).toBe(true);

    const dueSoonRes = await request(app)
      .get('/api/v1/tasks?dueSoon=true')
      .set('Cookie', mgrSession.cookieHeader);
    expect(dueSoonRes.status).toBe(200);
    expect(dueSoonRes.body.data.tasks.map((t) => t.title)).toEqual(['Due Soon Task']);
    expect(dueSoonRes.body.data.tasks[0].isDueSoon).toBe(true);
  });
});
