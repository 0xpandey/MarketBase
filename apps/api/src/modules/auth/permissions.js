import { USER_ROLES } from '../users/user.model.js';

export const PERMISSIONS = Object.freeze({
  USERS_MANAGE: 'users:manage',
  USERS_LIST_SALES_REPS: 'users:list_sales_reps',

  COMPANIES_READ: 'companies:read',
  COMPANIES_CREATE: 'companies:create',
  COMPANIES_UPDATE: 'companies:update',
  COMPANIES_REASSIGN_OWNER: 'companies:reassign_owner',
  COMPANIES_ARCHIVE: 'companies:archive',

  CONTACTS_READ: 'contacts:read',
  CONTACTS_WRITE: 'contacts:write',

  LEADS_READ: 'leads:read',
  LEADS_CREATE: 'leads:create',
  LEADS_UPDATE: 'leads:update',
  LEADS_REASSIGN: 'leads:reassign',
  LEADS_UPDATE_STATUS: 'leads:update_status',
  LEADS_ATTRIBUTE: 'leads:attribute',
  LEADS_ARCHIVE: 'leads:archive',

  ENQUIRIES_TRIAGE: 'enquiries:triage',

  ACTIVITIES_READ: 'activities:read',
  INTENT_RECALCULATE: 'intent:recalculate',

  CAMPAIGNS_READ: 'campaigns:read',
  CAMPAIGNS_MANAGE: 'campaigns:manage',

  ANALYTICS_READ: 'analytics:read',

  TASKS_READ: 'tasks:read',
  TASKS_CREATE: 'tasks:create',
  TASKS_UPDATE: 'tasks:update',
  TASKS_DELETE: 'tasks:delete',

  NOTIFICATIONS_READ_OWN: 'notifications:read_own',
  AI_QUERY: 'ai:query',
});

export const VALID_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));

const ROLE_PERMISSION_LISTS = Object.freeze({
  [USER_ROLES.ADMIN]: Object.freeze([...VALID_PERMISSIONS]),

  [USER_ROLES.SALES_MANAGER]: Object.freeze([
    PERMISSIONS.USERS_LIST_SALES_REPS,
    PERMISSIONS.COMPANIES_READ,
    PERMISSIONS.COMPANIES_CREATE,
    PERMISSIONS.COMPANIES_UPDATE,
    PERMISSIONS.COMPANIES_REASSIGN_OWNER,
    PERMISSIONS.COMPANIES_ARCHIVE,
    PERMISSIONS.CONTACTS_READ,
    PERMISSIONS.CONTACTS_WRITE,
    PERMISSIONS.LEADS_READ,
    PERMISSIONS.LEADS_CREATE,
    PERMISSIONS.LEADS_UPDATE,
    PERMISSIONS.LEADS_REASSIGN,
    PERMISSIONS.LEADS_UPDATE_STATUS,
    PERMISSIONS.LEADS_ATTRIBUTE,
    PERMISSIONS.LEADS_ARCHIVE,
    PERMISSIONS.ENQUIRIES_TRIAGE,
    PERMISSIONS.ACTIVITIES_READ,
    PERMISSIONS.INTENT_RECALCULATE,
    PERMISSIONS.CAMPAIGNS_READ,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.TASKS_READ,
    PERMISSIONS.TASKS_CREATE,
    PERMISSIONS.TASKS_UPDATE,
    PERMISSIONS.TASKS_DELETE,
    PERMISSIONS.NOTIFICATIONS_READ_OWN,
    PERMISSIONS.AI_QUERY,
  ]),

  [USER_ROLES.SALES_REP]: Object.freeze([
    PERMISSIONS.COMPANIES_READ,
    PERMISSIONS.COMPANIES_CREATE,
    PERMISSIONS.COMPANIES_UPDATE,
    PERMISSIONS.CONTACTS_READ,
    PERMISSIONS.CONTACTS_WRITE,
    PERMISSIONS.LEADS_READ,
    PERMISSIONS.LEADS_CREATE,
    PERMISSIONS.LEADS_UPDATE,
    PERMISSIONS.LEADS_UPDATE_STATUS,
    PERMISSIONS.ACTIVITIES_READ,
    PERMISSIONS.CAMPAIGNS_READ,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.TASKS_READ,
    PERMISSIONS.TASKS_CREATE,
    PERMISSIONS.TASKS_UPDATE,
    PERMISSIONS.TASKS_DELETE,
    PERMISSIONS.NOTIFICATIONS_READ_OWN,
    PERMISSIONS.AI_QUERY,
  ]),

  [USER_ROLES.MARKETING_MANAGER]: Object.freeze([
    PERMISSIONS.COMPANIES_READ,
    PERMISSIONS.CONTACTS_READ,
    PERMISSIONS.LEADS_READ,
    PERMISSIONS.LEADS_CREATE,
    PERMISSIONS.LEADS_ATTRIBUTE,
    PERMISSIONS.ACTIVITIES_READ,
    PERMISSIONS.CAMPAIGNS_READ,
    PERMISSIONS.CAMPAIGNS_MANAGE,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.TASKS_READ,
    PERMISSIONS.TASKS_CREATE,
    PERMISSIONS.TASKS_UPDATE,
    PERMISSIONS.TASKS_DELETE,
    PERMISSIONS.NOTIFICATIONS_READ_OWN,
    PERMISSIONS.AI_QUERY,
  ]),
});

const ROLE_PERMISSION_SETS = new Map(
  Object.entries(ROLE_PERMISSION_LISTS).map(([role, list]) => [role, new Set(list)])
);

/**
 * Returns true if the given role holds the requested permission.
 * Default-deny for unknown roles or unknown permissions.
 *
 * @param {unknown} role
 * @param {unknown} permission
 * @returns {boolean}
 */
export function hasPermission(role, permission) {
  if (typeof role !== 'string' || typeof permission !== 'string') {
    return false;
  }

  const permissionSet = ROLE_PERMISSION_SETS.get(role);
  if (!permissionSet) {
    return false;
  }

  return permissionSet.has(permission);
}

/**
 * Returns the frozen permission list for a role (empty array if unknown).
 *
 * @param {unknown} role
 * @returns {readonly string[]}
 */
export function getPermissionsForRole(role) {
  if (typeof role !== 'string') {
    return Object.freeze([]);
  }
  return ROLE_PERMISSION_LISTS[role] || Object.freeze([]);
}
