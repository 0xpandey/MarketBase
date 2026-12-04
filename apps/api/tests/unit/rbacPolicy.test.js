import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { requirePermission, requireRole } from '../../src/middleware/authorize.js';
import {
  assertCompanyAccess,
  assertContactAccess,
  assertLeadAccess,
  assertNoOwnershipEscalation,
  assertNotificationAccess,
  assertTaskAccess,
  buildCompanyScopeFilter,
  buildLeadScopeFilter,
  buildNotificationScopeFilter,
  buildTaskScopeFilter,
} from '../../src/modules/auth/authorization.policy.js';
import {
  PERMISSIONS,
  getPermissionsForRole,
  hasPermission,
} from '../../src/modules/auth/permissions.js';
import { USER_ROLES } from '../../src/modules/users/user.model.js';
import { AppError } from '../../src/shared/AppError.js';
import { assertValidObjectId, validateObjectIdParam } from '../../src/shared/objectId.js';

function makeActor(role, id = new mongoose.Types.ObjectId().toString(), isActive = true) {
  return { id, role, isActive };
}

describe('permissions matrix (unit)', () => {
  it('enforces exact role permissions and default-deny for unknown roles/permissions', () => {
    expect(hasPermission(USER_ROLES.ADMIN, PERMISSIONS.USERS_MANAGE)).toBe(true);
    expect(hasPermission(USER_ROLES.SALES_MANAGER, PERMISSIONS.USERS_MANAGE)).toBe(false);
    expect(hasPermission(USER_ROLES.SALES_MANAGER, PERMISSIONS.USERS_LIST_SALES_REPS)).toBe(true);
    expect(hasPermission(USER_ROLES.SALES_MANAGER, PERMISSIONS.ENQUIRIES_TRIAGE)).toBe(true);
    expect(hasPermission(USER_ROLES.SALES_MANAGER, PERMISSIONS.CAMPAIGNS_MANAGE)).toBe(false);

    expect(hasPermission(USER_ROLES.SALES_REP, PERMISSIONS.COMPANIES_CREATE)).toBe(true);
    expect(hasPermission(USER_ROLES.SALES_REP, PERMISSIONS.COMPANIES_ARCHIVE)).toBe(false);
    expect(hasPermission(USER_ROLES.SALES_REP, PERMISSIONS.LEADS_REASSIGN)).toBe(false);

    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.CAMPAIGNS_MANAGE)).toBe(true);
    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.COMPANIES_READ)).toBe(true);
    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.COMPANIES_CREATE)).toBe(false);
    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.LEADS_UPDATE_STATUS)).toBe(false);
    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.TASKS_READ)).toBe(false);
    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.TASKS_CREATE)).toBe(false);
    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.TASKS_UPDATE)).toBe(false);
    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.TASKS_DELETE)).toBe(false);
    expect(hasPermission(USER_ROLES.MARKETING_MANAGER, PERMISSIONS.NOTIFICATIONS_READ_OWN)).toBe(true);

    expect(hasPermission('superadmin', PERMISSIONS.USERS_MANAGE)).toBe(false);
    expect(hasPermission(USER_ROLES.ADMIN, 'unknown:perm')).toBe(false);
    expect(getPermissionsForRole('unknown')).toEqual([]);
  });
});

describe('requireRole & requirePermission middleware (unit)', () => {
  it('validates configuration at setup time and enforces 401/403/pass at request time', () => {
    expect(() => requireRole()).toThrow();
    expect(() => requireRole('superadmin')).toThrow();
    expect(() => requirePermission()).toThrow();
    expect(() => requirePermission('fake:perm')).toThrow();

    const adminOnly = requireRole(USER_ROLES.ADMIN);
    const manageCampaigns = requirePermission(PERMISSIONS.CAMPAIGNS_MANAGE);

    // Missing req.user -> 401
    const nextUnauth = vi.fn();
    adminOnly({}, {}, nextUnauth);
    expect(nextUnauth.mock.calls[0][0]).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' });

    // Inactive req.user -> 401
    const nextInactive = vi.fn();
    adminOnly({ user: makeActor(USER_ROLES.ADMIN, undefined, false) }, {}, nextInactive);
    expect(nextInactive.mock.calls[0][0]).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' });

    // Wrong role -> 403
    const nextDenied = vi.fn();
    adminOnly({ user: makeActor(USER_ROLES.SALES_REP) }, {}, nextDenied);
    expect(nextDenied.mock.calls[0][0]).toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Unknown role -> 403
    const nextUnknownRole = vi.fn();
    manageCampaigns({ user: makeActor('guest') }, {}, nextUnknownRole);
    expect(nextUnknownRole.mock.calls[0][0]).toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Authorized -> next() with no error
    const nextOk = vi.fn();
    manageCampaigns({ user: makeActor(USER_ROLES.MARKETING_MANAGER) }, {}, nextOk);
    expect(nextOk).toHaveBeenCalledWith();
  });
});

describe('ObjectId validator (unit)', () => {
  it('validates 24-char ObjectIds and rejects malformed identifiers with 400 INVALID_ID', () => {
    const id = new mongoose.Types.ObjectId().toString();
    expect(assertValidObjectId(id)).toBe(id);
    expect(() => assertValidObjectId('not-an-object-id', 'companyId')).toThrow(AppError);

    const mw = validateObjectIdParam('id');
    const nextBad = vi.fn();
    mw({ params: { id: '123' } }, {}, nextBad);
    expect(nextBad.mock.calls[0][0]).toMatchObject({ statusCode: 400, code: 'INVALID_ID' });

    const nextGood = vi.fn();
    mw({ params: { id } }, {}, nextGood);
    expect(nextGood).toHaveBeenCalledWith();
  });
});

describe('server-side query scoping & resource ownership policy (unit)', () => {
  it('builds server-side MongoDB scope filters per role', () => {
    const repId = new mongoose.Types.ObjectId().toString();
    const mktId = new mongoose.Types.ObjectId().toString();

    expect(buildCompanyScopeFilter(makeActor(USER_ROLES.ADMIN))).toEqual({});
    expect(buildCompanyScopeFilter(makeActor(USER_ROLES.SALES_MANAGER))).toEqual({});
    expect(buildCompanyScopeFilter(makeActor(USER_ROLES.MARKETING_MANAGER))).toEqual({});
    expect(String(buildCompanyScopeFilter(makeActor(USER_ROLES.SALES_REP, repId)).owner)).toBe(
      repId
    );

    expect(String(buildLeadScopeFilter(makeActor(USER_ROLES.SALES_REP, repId)).assignedTo)).toBe(
      repId
    );
    expect(buildLeadScopeFilter(makeActor(USER_ROLES.MARKETING_MANAGER, mktId))).toEqual({
      campaign: { $ne: null },
    });

    const taskFilter = buildTaskScopeFilter(makeActor(USER_ROLES.SALES_REP, repId));
    expect(taskFilter.$or).toHaveLength(2);
    expect(() => buildTaskScopeFilter(makeActor(USER_ROLES.MARKETING_MANAGER, mktId))).toThrow(
      /Access denied/
    );
    expect(() =>
      assertTaskAccess(makeActor(USER_ROLES.MARKETING_MANAGER, mktId), {
        _id: new mongoose.Types.ObjectId(),
        assignedTo: mktId,
        createdBy: mktId,
      })
    ).toThrow(/Access denied/);

    expect(
      String(buildNotificationScopeFilter(makeActor(USER_ROLES.ADMIN, repId)).recipient)
    ).toBe(repId);
  });

  it('enforces Company, Contact (company-boundary), Lead, Task, and Notification ownership rules', () => {
    const repA = makeActor(USER_ROLES.SALES_REP);
    const repB = makeActor(USER_ROLES.SALES_REP);
    const mkt = makeActor(USER_ROLES.MARKETING_MANAGER);
    const mgr = makeActor(USER_ROLES.SALES_MANAGER);
    const admin = makeActor(USER_ROLES.ADMIN);

    const companyA = { _id: new mongoose.Types.ObjectId(), owner: repA.id };
    const companyB = { _id: new mongoose.Types.ObjectId(), owner: repB.id };

    // Company ownership & anti-enumeration
    expect(() => assertCompanyAccess(repA, companyA, { action: 'update' })).not.toThrow();
    expect(() => assertCompanyAccess(repA, companyB, { action: 'read' })).toThrow(/permission/);
    expect(() =>
      assertCompanyAccess(repA, companyB, { action: 'read', notFoundOnDeny: true })
    ).toThrow(/Company not found/);
    expect(() => assertCompanyAccess(repA, companyA, { action: 'archive' })).toThrow(/archive/);
    expect(() => assertCompanyAccess(mkt, companyA, { action: 'read' })).not.toThrow();
    expect(() => assertCompanyAccess(mkt, companyA, { action: 'update' })).toThrow(/read-only/);
    expect(() => assertCompanyAccess(mgr, companyB, { action: 'archive' })).not.toThrow();

    // Contact cross-company boundary IDOR check
    const contactInA = { _id: new mongoose.Types.ObjectId(), company: companyA._id };
    expect(() =>
      assertContactAccess(admin, contactInA, companyB, { action: 'read' })
    ).toThrow(/Contact not found/);
    expect(() =>
      assertContactAccess(repA, contactInA, companyA, { action: 'write' })
    ).not.toThrow();
    expect(() =>
      assertContactAccess(repB, contactInA, companyA, { action: 'read', notFoundOnDeny: true })
    ).toThrow(/Contact not found/);
    expect(() =>
      assertContactAccess(mkt, contactInA, companyA, { action: 'write' })
    ).toThrow(/read-only/);

    // Lead access
    const organicLead = { _id: new mongoose.Types.ObjectId(), assignedTo: repA.id, campaign: null };
    const campaignLead = {
      _id: new mongoose.Types.ObjectId(),
      assignedTo: repA.id,
      campaign: new mongoose.Types.ObjectId(),
    };
    expect(() => assertLeadAccess(repA, organicLead, { action: 'update_status' })).not.toThrow();
    expect(() => assertLeadAccess(repB, organicLead, { action: 'read' })).toThrow(/permission/);
    expect(() => assertLeadAccess(mkt, organicLead, { action: 'read' })).toThrow(/permission/);
    expect(() => assertLeadAccess(mkt, campaignLead, { action: 'read' })).not.toThrow();
    expect(() => assertLeadAccess(mkt, campaignLead, { action: 'update_status' })).toThrow(
      /cannot modify/
    );

    // Task access
    const task = {
      _id: new mongoose.Types.ObjectId(),
      createdBy: repA.id,
      assignedTo: repB.id,
    };
    expect(() => assertTaskAccess(repB, task, { action: 'update' })).not.toThrow();
    expect(() => assertTaskAccess(repB, task, { action: 'delete' })).toThrow(/permission/);
    expect(() =>
      assertTaskAccess(repB, task, { action: 'delete', notFoundOnDeny: true })
    ).toThrow(/Task not found/);
    expect(() => assertTaskAccess(repA, task, { action: 'delete' })).not.toThrow();

    // Notification recipient-only (even Admin cannot read another user's notification)
    const notif = { _id: new mongoose.Types.ObjectId(), recipient: repA.id };
    expect(() => assertNotificationAccess(repA, notif)).not.toThrow();
    expect(() => assertNotificationAccess(admin, notif)).toThrow(/Notification not found/);

    // Ownership escalation guard
    expect(() => assertNoOwnershipEscalation(repA, { owner: repB.id })).toThrow(/ownership/);
    expect(() => assertNoOwnershipEscalation(repA, { assignedTo: repB.id })).toThrow(/assign/);
    expect(() => assertNoOwnershipEscalation(mgr, { owner: repB.id })).not.toThrow();
  });
});
