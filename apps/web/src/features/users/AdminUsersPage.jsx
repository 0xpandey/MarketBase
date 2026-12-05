import { useCallback, useEffect, useState } from 'react';
import { ApiClientError } from '../../services/apiClient.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ALL_ACTIVE_ROLES, ROLE_LABELS, getRoleLabel } from '../auth/roles.js';
import { ConfirmUserActionModal } from './ConfirmUserActionModal.jsx';
import { CreateUserModal } from './CreateUserModal.jsx';
import { createUser, listUsers, updateUser } from './usersApi.js';

function formatDateTime(value) {
  if (!value) {
    return 'Never';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Never';
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function mapServerFieldErrors(err) {
  const mapped = {};
  if (Array.isArray(err?.details)) {
    for (const item of err.details) {
      if (item?.field && item?.message && !mapped[item.field]) {
        mapped[item.field] = item.message;
      }
    }
  }
  return mapped;
}

function formatActionError(err) {
  if (err instanceof ApiClientError && err.code === 'LAST_ADMIN_PROTECTED') {
    return `${err.message} Assign another active Admin before demoting or deactivating this account.`;
  }
  return err?.message || 'Unable to update user. Please try again.';
}

/**
 * Admin-only User Management page (`/admin/users`).
 * Supports paginated directory, search/role/status filtering, user creation,
 * role assignment, and account activation/deactivation.
 */
export function AdminUsersPage() {
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Search & filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  // Create user modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createFieldErrors, setCreateFieldErrors] = useState({});

  // Confirm role / status change modal
  const [pendingAction, setPendingAction] = useState(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const result = await listUsers({
        search: debouncedSearch,
        role: roleFilter,
        isActive: statusFilter,
        sort: '-createdAt',
        page,
        limit: 20,
      });
      setUsers(result.users);
      setMeta(result.meta);
    } catch (err) {
      setError(err?.message || 'Unable to load users. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, roleFilter, statusFilter, page]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter('');
    setStatusFilter('');
    setPage(1);
  }

  async function handleCreateUser(payload) {
    setIsCreating(true);
    setCreateError('');
    setCreateFieldErrors({});
    setSuccessMessage('');

    try {
      const created = await createUser(payload);
      setIsCreateOpen(false);
      setSuccessMessage(
        `User "${created?.name || payload.name}" (${getRoleLabel(created?.role || payload.role)}) created successfully.`
      );
      await fetchUsers();
      return true;
    } catch (err) {
      if (err instanceof ApiClientError) {
        setCreateFieldErrors(mapServerFieldErrors(err));
        setCreateError(err.message || 'Unable to create user.');
      } else {
        setCreateError(err?.message || 'Unable to create user.');
      }
      return false;
    } finally {
      setIsCreating(false);
    }
  }

  function requestRoleChange(targetUser, nextRole) {
    if (!nextRole || nextRole === targetUser.role) {
      return;
    }
    setActionError('');
    setPendingAction({
      type: 'role',
      user: targetUser,
      nextRole,
      title: 'Confirm Role Change',
      description: `Change ${targetUser.name}'s role from ${getRoleLabel(targetUser.role)} to ${getRoleLabel(nextRole)}? Permissions take effect immediately.`,
      confirmLabel: 'Update Role',
      tone: 'primary',
    });
  }

  function requestStatusToggle(targetUser) {
    const nextIsActive = !targetUser.isActive;
    setActionError('');
    setPendingAction({
      type: 'status',
      user: targetUser,
      nextIsActive,
      title: nextIsActive ? 'Activate User Account' : 'Deactivate User Account',
      description: nextIsActive
        ? `Re-activate ${targetUser.name} (${targetUser.email}) so they can sign in again?`
        : `Deactivate ${targetUser.name} (${targetUser.email})? This immediately revokes all active sessions and prevents sign-in.`,
      confirmLabel: nextIsActive ? 'Activate' : 'Deactivate',
      tone: nextIsActive ? 'primary' : 'danger',
    });
  }

  async function handleConfirmAction() {
    if (!pendingAction) {
      return;
    }

    setIsUpdating(true);
    setActionError('');
    setSuccessMessage('');

    const targetId = pendingAction.user.id || pendingAction.user._id;
    const payload =
      pendingAction.type === 'role'
        ? { role: pendingAction.nextRole }
        : { isActive: pendingAction.nextIsActive };

    try {
      const updated = await updateUser(targetId, payload);
      setPendingAction(null);
      setSuccessMessage(
        pendingAction.type === 'role'
          ? `Updated ${updated?.name || pendingAction.user.name}'s role to ${getRoleLabel(updated?.role || pendingAction.nextRole)}.`
          : `${updated?.name || pendingAction.user.name} has been ${pendingAction.nextIsActive ? 'activated' : 'deactivated'}.`
      );
      await fetchUsers();
    } catch (err) {
      setActionError(formatActionError(err));
    } finally {
      setIsUpdating(false);
    }
  }

  const hasActiveFilters = Boolean(debouncedSearch || roleFilter || statusFilter);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-ink-primary">
            User Management
          </h1>
          <p className="mt-1 text-[13.5px] leading-[20px] text-ink-secondary">
            Provision team accounts, assign roles, and manage active workspace access.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError('');
            setCreateFieldErrors({});
            setIsCreateOpen(true);
          }}
          className="inline-flex items-center justify-center h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:opacity-95 self-start sm:self-auto"
        >
          + Create User
        </button>
      </div>

      {successMessage && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-control border border-[#bbf7d0] bg-[#f0fdf4] px-4 py-2.5 text-[13px] leading-[18px] text-[#166534]"
        >
          {successMessage}
        </div>
      )}

      {/* Search & filters */}
      <div className="bg-surface border border-hairline rounded-card p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex-1 min-w-0">
          <label htmlFor="users-search" className="sr-only">
            Search users by name or email
          </label>
          <input
            id="users-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <label htmlFor="users-role-filter" className="sr-only">
              Filter by role
            </label>
            <select
              id="users-role-filter"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            >
              <option value="">All roles</option>
              {ALL_ACTIVE_ROLES.map((roleKey) => (
                <option key={roleKey} value={roleKey}>
                  {ROLE_LABELS[roleKey]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="users-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="users-status-filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            >
              <option value="">All statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-9 px-3 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-secondary hover:bg-subtle hover:text-ink-primary"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Directory table states */}
      {error ? (
        <div
          role="alert"
          className="bg-surface border border-[#fecaca] rounded-card p-6 text-center space-y-3"
        >
          <p className="text-[13.5px] font-medium text-[#991b1b]">{error}</p>
          <button
            type="button"
            onClick={fetchUsers}
            className="h-8 px-3.5 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle"
          >
            Retry
          </button>
        </div>
      ) : isLoading ? (
        <div
          role="status"
          aria-label="Loading users"
          className="bg-surface border border-hairline rounded-card p-6 space-y-3 animate-pulse"
        >
          <div className="h-4 w-48 bg-subtle rounded" />
          <div className="h-10 bg-subtle rounded" />
          <div className="h-10 bg-subtle rounded" />
          <div className="h-10 bg-subtle rounded" />
        </div>
      ) : users.length === 0 ? (
        <div className="bg-surface border border-hairline rounded-card p-8 text-center space-y-2">
          <p className="text-[14px] font-medium text-ink-primary">No users found</p>
          <p className="text-[13px] text-ink-secondary">
            {hasActiveFilters
              ? 'Try adjusting your search or filter criteria.'
              : 'Create a user account to get started.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-2 h-8 px-3.5 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="bg-surface border border-hairline rounded-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-hairline bg-subtle/60 text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Last Login</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13.5px]">
                {users.map((row) => {
                  const rowId = row.id || row._id;
                  const isSelf = Boolean(currentUser?.id && rowId === currentUser.id);

                  return (
                    <tr key={rowId} className="hover:bg-subtle/40">
                      <td className="py-3 px-4 font-medium text-ink-primary whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>{row.name}</span>
                          {isSelf && (
                            <span className="px-1.5 py-0.5 rounded-control border border-hairline bg-subtle text-[11px] font-medium text-ink-secondary">
                              You
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-ink-secondary whitespace-nowrap">{row.email}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-control border border-hairline bg-subtle text-[12px] font-medium text-ink-primary">
                          {getRoleLabel(row.role)}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={[
                            'inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium',
                            row.isActive
                              ? 'border-[#bbf7d0] bg-[#f0fdf4] text-[#166534]'
                              : 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b]',
                          ].join(' ')}
                        >
                          {row.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-ink-secondary tabular-nums whitespace-nowrap">
                        {formatDateTime(row.lastLoginAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <label htmlFor={`role-select-${rowId}`} className="sr-only">
                            Change role for {row.name}
                          </label>
                          <select
                            id={`role-select-${rowId}`}
                            value={row.role}
                            disabled={isSelf}
                            title={
                              isSelf
                                ? 'You cannot change your own role while signed in.'
                                : `Change role for ${row.name}`
                            }
                            onChange={(e) => requestRoleChange(row, e.target.value)}
                            className="h-8 px-2 rounded-control border border-strong bg-surface text-[12.5px] text-ink-primary disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {ALL_ACTIVE_ROLES.map((roleKey) => (
                              <option key={roleKey} value={roleKey}>
                                {ROLE_LABELS[roleKey]}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isSelf}
                            title={
                              isSelf
                                ? 'You cannot deactivate your own active session here.'
                                : undefined
                            }
                            onClick={() => requestStatusToggle(row)}
                            className={[
                              'h-8 px-2.5 rounded-control border text-[12.5px] font-medium disabled:opacity-50 disabled:cursor-not-allowed',
                              row.isActive
                                ? 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b] hover:bg-[#fee2e2]'
                                : 'border-strong bg-surface text-ink-primary hover:bg-subtle',
                            ].join(' ')}
                          >
                            {row.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-hairline flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[12.5px] text-ink-secondary">
            <span className="tabular-nums">
              Page {meta.page} of {Math.max(meta.totalPages, 1)} ({meta.total}{' '}
              {meta.total === 1 ? 'user' : 'users'})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 px-3 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={meta.page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 px-3 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {isCreateOpen && (
        <CreateUserModal
          isSubmitting={isCreating}
          serverError={createError}
          serverFieldErrors={createFieldErrors}
          onClose={() => setIsCreateOpen(false)}
          onSubmit={handleCreateUser}
        />
      )}

      {pendingAction && (
        <ConfirmUserActionModal
          title={pendingAction.title}
          description={pendingAction.description}
          confirmLabel={pendingAction.confirmLabel}
          tone={pendingAction.tone}
          isSubmitting={isUpdating}
          error={actionError}
          onClose={() => setPendingAction(null)}
          onConfirm={handleConfirmAction}
        />
      )}
    </div>
  );
}
