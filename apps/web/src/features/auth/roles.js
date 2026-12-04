export const USER_ROLES = Object.freeze({
  ADMIN: 'admin',
  SALES_MANAGER: 'sales_manager',
  SALES_REP: 'sales_rep',
  MARKETING_MANAGER: 'marketing_manager',
});

export const ALL_ACTIVE_ROLES = Object.freeze(Object.values(USER_ROLES));

export const ROLE_LABELS = Object.freeze({
  [USER_ROLES.ADMIN]: 'Admin',
  [USER_ROLES.SALES_MANAGER]: 'Sales Manager',
  [USER_ROLES.SALES_REP]: 'Sales Representative',
  [USER_ROLES.MARKETING_MANAGER]: 'Marketing Manager',
});

export const SALES_TASK_ROLES = Object.freeze([
  USER_ROLES.ADMIN,
  USER_ROLES.SALES_MANAGER,
  USER_ROLES.SALES_REP,
]);

export const WORKSPACE_NAV_ITEMS = Object.freeze([
  { to: '/dashboard', label: 'Dashboard', allowedRoles: ALL_ACTIVE_ROLES },
  { to: '/companies', label: 'Companies', allowedRoles: ALL_ACTIVE_ROLES },
  { to: '/contacts', label: 'Contacts', allowedRoles: ALL_ACTIVE_ROLES },
  { to: '/leads', label: 'Leads', allowedRoles: ALL_ACTIVE_ROLES },
  { to: '/campaigns', label: 'Campaigns', allowedRoles: ALL_ACTIVE_ROLES },
  { to: '/analytics', label: 'Analytics', allowedRoles: ALL_ACTIVE_ROLES },
  { to: '/tasks', label: 'Tasks', allowedRoles: SALES_TASK_ROLES },
]);

export const SYSTEM_NAV_ITEMS = Object.freeze([
  { to: '/notifications', label: 'Notifications', allowedRoles: ALL_ACTIVE_ROLES },
  { to: '/settings', label: 'Settings', planned: true, allowedRoles: ALL_ACTIVE_ROLES },
  {
    to: '/admin/users',
    label: 'User Management',
    planned: true,
    allowedRoles: Object.freeze([USER_ROLES.ADMIN]),
  },
]);

/**
 * Returns a human-readable label for a canonical MarketPulse role.
 *
 * @param {string | undefined} role
 * @returns {string}
 */
export function getRoleLabel(role) {
  return ROLE_LABELS[role] || 'Unknown Role';
}

/**
 * UI-only visibility helper based on backend-provided `user.role`.
 * Security enforcement remains exclusively on the Express backend.
 *
 * @param {string | undefined} role
 * @param {readonly string[]} [allowedRoles]
 * @returns {boolean}
 */
export function canAccessRoles(role, allowedRoles = ALL_ACTIVE_ROLES) {
  if (!role || !Array.isArray(allowedRoles)) {
    return false;
  }
  return allowedRoles.includes(role);
}
