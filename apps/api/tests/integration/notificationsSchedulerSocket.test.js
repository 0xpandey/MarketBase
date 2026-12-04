import http from 'node:http';
import { io as createSocketClient } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import {
  buildTaskDueSoonDeduplicationKey,
  createTaskDueScheduler,
  runTaskDueCheck,
} from '../../src/jobs/taskDueScheduler.js';
import { signAccessToken } from '../../src/modules/auth/jwt.utils.js';
import { Company } from '../../src/modules/companies/company.model.js';
import { Lead } from '../../src/modules/leads/lead.model.js';
import {
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
  Notification,
} from '../../src/modules/notifications/notification.model.js';
import { createAndDeliverNotification } from '../../src/modules/notifications/notifications.service.js';
import { Task } from '../../src/modules/tasks/task.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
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
  JWT_ACCESS_SECRET: 'notif_socket_integration_jwt_secret_min_32_chars',
  CSRF_SECRET: 'notif_socket_integration_csrf_secret_min_32_chars',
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

async function authSessionForUser(app, userDoc, { nowSec } = {}) {
  const csrfRes = await request(app).get('/api/v1/auth/csrf-token').set('Origin', ORIGIN);
  const csrfCookies = extractCookieMap(csrfRes.headers['set-cookie']);
  const csrfToken = csrfCookies.get('mp_csrf');
  const accessToken = signAccessToken(
    { sub: String(userDoc._id), role: userDoc.role },
    {
      secret: testConfig.jwtAccessSecret,
      expiresInSeconds: testConfig.jwtAccessExpiresInSeconds,
      nowSec,
    }
  );

  return {
    accessToken,
    cookieHeader: `mp_access_token=${accessToken}; mp_csrf=${csrfToken}`,
    csrfToken,
  };
}

function connectSocket(baseUrl, cookieHeader) {
  return new Promise((resolve, reject) => {
    const socket = createSocketClient(baseUrl, {
      path: SOCKET_IO_PATH,
      transports: ['websocket', 'polling'],
      extraHeaders: cookieHeader ? { Cookie: cookieHeader } : {},
      reconnection: false,
    });

    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 5000);

    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(err);
    });
  });
}

describe('Notifications, Due-Soon Scheduler & Socket.IO (integration)', () => {
  let app;
  let httpServer;
  let io;
  let baseUrl;
  let managerUser;
  let userA;
  let userB;
  let inactiveUser;
  let companyA;
  const openSockets = [];

  beforeAll(async () => {
    await connectTestDb(testConfig.mongoUri);
    await Promise.all([Notification.syncIndexes(), Task.syncIndexes()]);
    app = createApp({ config: testConfig });
    httpServer = http.createServer(app);
    io = initSocketServer(httpServer, { config: testConfig });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const addr = httpServer.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    for (const s of openSockets) {
      s.disconnect();
    }
    setSocketIoInstance(null);
    await new Promise((resolve) => io.close(resolve));
    await disconnectTestDb();
  });

  afterEach(() => {
    while (openSockets.length > 0) {
      openSockets.pop().disconnect();
    }
  });

  beforeEach(async () => {
    assertIsolatedTestDb();
    await Promise.all([
      User.deleteMany({}),
      Company.deleteMany({}),
      Lead.deleteMany({}),
      Task.deleteMany({}),
      Notification.deleteMany({}),
    ]);

    [managerUser, userA, userB, inactiveUser] = await User.create([
      { name: 'Manager', email: 'mgr@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.SALES_MANAGER, isActive: true },
      { name: 'User A', email: 'usera@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.SALES_REP, isActive: true },
      { name: 'User B', email: 'userb@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.SALES_REP, isActive: true },
      { name: 'Inactive', email: 'inactive@mp.test', passwordHash: PASSWORD_HASH, role: USER_ROLES.SALES_REP, isActive: false },
    ]);

    companyA = await Company.create({
      name: 'Aura Jewels',
      industry: 'Jewellery',
      country: 'India',
      companySize: 'medium',
      owner: userA._id,
    });
  });

  describe('Notifications REST API', () => {
    it('enforces recipient-only access, pagination, unreadOnly, unread-count, and mark-read', async () => {
      const sessionA = await authSessionForUser(app, userA);
      const sessionB = await authSessionForUser(app, userB);

      const n1 = await Notification.create({
        recipient: userA._id,
        type: NOTIFICATION_TYPES.TASK_DUE_SOON,
        title: 'Task 1 due soon',
        message: 'Check task 1',
      });
      await Notification.create({
        recipient: userA._id,
        type: NOTIFICATION_TYPES.LEAD_ASSIGNED,
        title: 'Lead assigned',
        message: 'Check lead',
        isRead: true,
        readAt: new Date(),
      });
      const nB = await Notification.create({
        recipient: userB._id,
        type: NOTIFICATION_TYPES.TASK_DUE_SOON,
        title: 'User B alert',
        message: 'Private to B',
      });

      // Rejects recipient spoofing query param
      const spoofRes = await request(app)
        .get(`/api/v1/notifications?recipient=${userB._id}`)
        .set('Cookie', sessionA.cookieHeader);
      expect(spoofRes.status).toBe(400);

      const listA = await request(app)
        .get('/api/v1/notifications?unreadOnly=true&page=1&limit=10')
        .set('Cookie', sessionA.cookieHeader);
      expect(listA.status).toBe(200);
      expect(listA.body.data.notifications).toHaveLength(1);
      expect(listA.body.meta.unreadCount).toBe(1);

      const countA = await request(app)
        .get('/api/v1/notifications/unread-count')
        .set('Cookie', sessionA.cookieHeader);
      expect(countA.status).toBe(200);
      expect(countA.body.data.count).toBe(1);

      // User A cannot mark User B's notification as read
      const crossRead = await request(app)
        .patch(`/api/v1/notifications/${nB._id}/read`)
        .set('Origin', ORIGIN)
        .set('Cookie', sessionA.cookieHeader)
        .set('X-CSRF-Token', sessionA.csrfToken)
        .send({});
      expect(crossRead.status).toBe(404);

      // User A marks own notification as read
      const markOne = await request(app)
        .patch(`/api/v1/notifications/${n1._id}/read`)
        .set('Origin', ORIGIN)
        .set('Cookie', sessionA.cookieHeader)
        .set('X-CSRF-Token', sessionA.csrfToken)
        .send({});
      expect(markOne.status).toBe(200);
      expect(markOne.body.data.notification.isRead).toBe(true);

      // User B marks all read
      const markAllB = await request(app)
        .patch('/api/v1/notifications/read-all')
        .set('Origin', ORIGIN)
        .set('Cookie', sessionB.cookieHeader)
        .set('X-CSRF-Token', sessionB.csrfToken)
        .send({});
      expect(markAllB.status).toBe(200);
      expect(markAllB.body.data.modifiedCount).toBe(1);
    });

    it('handles duplicate deduplicationKey (11000) idempotently without throwing', async () => {
      const key = 'task_due_soon:507f1f77bcf86cd799439011:2026-12-05T10:00:00.000Z';
      const first = await createAndDeliverNotification({
        recipient: userA._id,
        type: NOTIFICATION_TYPES.TASK_DUE_SOON,
        title: 'Due soon',
        message: 'First run',
        deduplicationKey: key,
      });
      const second = await createAndDeliverNotification({
        recipient: userA._id,
        type: NOTIFICATION_TYPES.TASK_DUE_SOON,
        title: 'Due soon',
        message: 'Retry run',
        deduplicationKey: key,
      });

      expect(first.created).toBe(true);
      expect(second.created).toBe(false);
      expect(second.deduplicated).toBe(true);
      expect(await Notification.countDocuments({ deduplicationKey: key })).toBe(1);
    });
  });

  describe('Due-Soon Scheduler', () => {
    it('creates reminders only for non-completed tasks within 24h and deduplicates repeated runs & edits', async () => {
      const now = new Date('2026-12-04T12:00:00.000Z');
      const dueWithin24h = new Date('2026-12-05T06:00:00.000Z');
      const dueOutside24h = new Date('2026-12-06T12:00:00.000Z');

      const dueSoonTask = await Task.create({
        title: 'Call Aura Jewels',
        company: companyA._id,
        assignedTo: userA._id,
        createdBy: managerUser._id,
        dueDate: dueWithin24h,
        status: 'pending',
      });
      await Task.create({
        title: 'Far future task',
        company: companyA._id,
        assignedTo: userA._id,
        createdBy: managerUser._id,
        dueDate: dueOutside24h,
        status: 'pending',
      });
      await Task.create({
        title: 'Already completed task',
        company: companyA._id,
        assignedTo: userA._id,
        createdBy: managerUser._id,
        dueDate: dueWithin24h,
        status: 'completed',
        completedAt: now,
      });
      await Task.create({
        title: 'Archived due-soon task',
        company: companyA._id,
        assignedTo: userA._id,
        createdBy: managerUser._id,
        dueDate: dueWithin24h,
        status: 'pending',
        isArchived: true,
      });

      const firstRun = await runTaskDueCheck({ now });
      expect(firstRun).toEqual({ scanned: 1, created: 1, deduplicated: 0 });

      // Repeated run / restart recovery produces zero duplicates
      const secondRun = await runTaskDueCheck({ now });
      expect(secondRun).toEqual({ scanned: 1, created: 0, deduplicated: 1 });

      // Editing title without changing dueDate does NOT duplicate
      dueSoonTask.title = 'Call Aura Jewels (Updated)';
      await dueSoonTask.save();
      const afterTitleEdit = await runTaskDueCheck({ now });
      expect(afterTitleEdit).toEqual({ scanned: 1, created: 0, deduplicated: 1 });

      // Changing dueDate generates a new reminder for the new dueDateISO
      const newDue = new Date('2026-12-05T09:00:00.000Z');
      dueSoonTask.dueDate = newDue;
      await dueSoonTask.save();
      const afterDueChange = await runTaskDueCheck({ now });
      expect(afterDueChange).toEqual({ scanned: 1, created: 1, deduplicated: 0 });
      expect(
        await Notification.findOne({
          deduplicationKey: buildTaskDueSoonDeduplicationKey(dueSoonTask._id, newDue),
        })
      ).toBeTruthy();
    });

    it('protects against overlapping runs and supports start/stop lifecycle', async () => {
      await Task.create({
        title: 'Overlap check task',
        company: companyA._id,
        assignedTo: userA._id,
        createdBy: managerUser._id,
        dueDate: new Date(Date.now() + 2 * 3600_000),
        status: 'pending',
      });

      let release;
      const blocker = new Promise((resolve) => {
        release = resolve;
      });
      const slowDeliver = vi.fn(async (payload) => {
        await blocker;
        return createAndDeliverNotification(payload);
      });

      const scheduler = createTaskDueScheduler({
        intervalMs: 60_000,
        startupDelayMs: 60_000,
        deliverNotification: slowDeliver,
      });

      scheduler.start();
      expect(scheduler.isStarted()).toBe(true);

      const firstPromise = scheduler.runNow();
      const overlapResult = await scheduler.runNow();
      expect(overlapResult.skippedOverlap).toBe(true);

      release();
      const firstResult = await firstPromise;
      expect(firstResult.created).toBe(1);

      scheduler.stop();
      expect(scheduler.isStarted()).toBe(false);
    });
  });

  describe('Socket.IO Auth, Room Authorization & Post-Commit Delivery', () => {
    it('rejects unauthenticated, invalid, expired, inactive, and passwordChangedAt-invalidated sockets', async () => {
      await expect(connectSocket(baseUrl, '')).rejects.toThrow();
      await expect(connectSocket(baseUrl, 'mp_access_token=invalid.jwt.token')).rejects.toThrow();

      // Expired JWT token
      const expiredSession = await authSessionForUser(app, userA, {
        nowSec: Math.floor(Date.now() / 1000) - 3600,
      });
      await expect(connectSocket(baseUrl, expiredSession.cookieHeader)).rejects.toThrow();

      const inactiveSession = await authSessionForUser(app, inactiveUser);
      await expect(connectSocket(baseUrl, inactiveSession.cookieHeader)).rejects.toThrow();

      // Token issued before passwordChangedAt is rejected
      const pastSec = Math.floor(Date.now() / 1000) - 60;
      const oldSession = await authSessionForUser(app, userA, { nowSec: pastSec });
      userA.passwordChangedAt = new Date();
      await userA.save();
      await expect(connectSocket(baseUrl, oldSession.cookieHeader)).rejects.toThrow();
    });

    it('isolates recipients to personal rooms, rejects arbitrary joins, and emits only after persistence', async () => {
      const sessionA = await authSessionForUser(app, userA);
      const sessionB = await authSessionForUser(app, userB);

      const socketA = await connectSocket(baseUrl, sessionA.cookieHeader);
      const socketB = await connectSocket(baseUrl, sessionB.cookieHeader);
      openSockets.push(socketA, socketB);

      // Verify server-side room membership: only personal user:${userId} room, never role:* rooms
      const serverRoomsForA = io.sockets.adapter.sids.get(socketA.id);
      expect(serverRoomsForA).toBeTruthy();
      expect([...serverRoomsForA]).toEqual([socketA.id, `user:${userA._id}`]);

      // Arbitrary room join rejected
      const joinAck = await new Promise((resolve) => {
        socketA.emit('join', `user:${userB._id}`, resolve);
      });
      expect(joinAck).toEqual({
        code: 'FORBIDDEN',
        message: 'Arbitrary room subscriptions are not permitted.',
      });

      const receivedA = [];
      const receivedB = [];
      socketA.on('notification:new', (payload) => receivedA.push(payload));
      socketB.on('notification:new', (payload) => receivedB.push(payload));

      // Deliver notification to User A
      await createAndDeliverNotification({
        recipient: userA._id,
        type: NOTIFICATION_TYPES.LEAD_ASSIGNED,
        title: 'Assigned to A',
        message: 'Lead X assigned to A',
        entityType: NOTIFICATION_ENTITY_TYPES.LEAD,
        entityId: userA._id,
        deduplicationKey: 'socket_test_unique_1',
      });

      await new Promise((r) => setTimeout(r, 150));
      expect(receivedA).toHaveLength(1);
      expect(receivedA[0].title).toBe('Assigned to A');
      expect(receivedB).toHaveLength(0);

      // Failed/deduplicated persistence must NOT emit Socket.IO event
      const dupResult = await createAndDeliverNotification({
        recipient: userA._id,
        type: NOTIFICATION_TYPES.LEAD_ASSIGNED,
        title: 'Duplicate should not emit',
        message: 'Duplicate',
        deduplicationKey: 'socket_test_unique_1',
      });
      expect(dupResult.deduplicated).toBe(true);

      await expect(
        createAndDeliverNotification({
          recipient: userA._id,
          type: 'invalid_type',
          title: 'Invalid should not emit',
          message: 'Should fail validation before emit',
        })
      ).rejects.toThrow();

      await new Promise((r) => setTimeout(r, 100));
      expect(receivedA).toHaveLength(1);
    });

    it('delivers Lead assignment and Lead status change notifications post-commit', async () => {
      const mgrSession = await authSessionForUser(app, managerUser);
      const sessionA = await authSessionForUser(app, userA);
      const socketA = await connectSocket(baseUrl, sessionA.cookieHeader);
      openSockets.push(socketA);

      const eventsA = [];
      socketA.on('notification:new', (payload) => eventsA.push(payload));

      // Manager creates lead assigned to User A -> lead_assigned
      const createLeadRes = await request(app)
        .post('/api/v1/leads')
        .set('Origin', ORIGIN)
        .set('Cookie', mgrSession.cookieHeader)
        .set('X-CSRF-Token', mgrSession.csrfToken)
        .send({
          title: 'Enterprise Jewellery Rollout',
          company: String(companyA._id),
          assignedTo: String(userA._id),
          source: 'manual',
        });
      expect(createLeadRes.status).toBe(201);
      const leadId = createLeadRes.body.data.lead._id;

      // Manager transitions lead status -> lead_status_changed (post-commit)
      const transitionRes = await request(app)
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Origin', ORIGIN)
        .set('Cookie', mgrSession.cookieHeader)
        .set('X-CSRF-Token', mgrSession.csrfToken)
        .send({ status: 'contacted' });
      expect(transitionRes.status).toBe(200);

      await new Promise((r) => setTimeout(r, 150));
      expect(eventsA.map((e) => e.type)).toEqual(['lead_assigned', 'lead_status_changed']);
    });
  });
});
