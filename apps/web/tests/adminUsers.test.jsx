import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/App.jsx';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import { AdminUsersPage } from '../src/features/users/AdminUsersPage.jsx';
import { ApiClientError, apiClient } from '../src/services/apiClient.js';

const ADMIN_USER = {
  id: 'u-admin',
  name: 'Platform Admin',
  email: 'admin@marketpulse.local',
  role: 'admin',
  isActive: true,
  lastLoginAt: '2026-12-01T10:00:00.000Z',
};

const MOCK_USERS = [
  {
    id: 'u-admin',
    name: 'Platform Admin',
    email: 'admin@marketpulse.local',
    role: 'admin',
    isActive: true,
    lastLoginAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'u-rep-1',
    name: 'Aarav Mehta',
    email: 'aarav@marketpulse.local',
    role: 'sales_rep',
    isActive: true,
    lastLoginAt: '2026-12-02T09:30:00.000Z',
  },
  {
    id: 'u-mgr-1',
    name: 'Priya Nair',
    email: 'priya@marketpulse.local',
    role: 'marketing_manager',
    isActive: false,
    lastLoginAt: null,
  },
];

function renderAdminUsersPage(user = ADMIN_USER) {
  return render(
    <MemoryRouter>
      <AuthProvider initialUser={user}>
        <AdminUsersPage />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Admin User Management (/admin/users RTL)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists users, supports search, role/status filters, and pagination', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path.includes('page=2')) {
        return {
          data: {
            users: [MOCK_USERS[2]],
          },
          meta: { page: 2, limit: 20, total: 21, totalPages: 2 },
        };
      }
      if (path.includes('search=aarav')) {
        return {
          data: { users: [MOCK_USERS[1]] },
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        };
      }
      return {
        data: { users: MOCK_USERS.slice(0, 2) },
        meta: { page: 1, limit: 20, total: 21, totalPages: 2 },
      };
    });

    renderAdminUsersPage();

    await waitFor(() => {
      expect(screen.getByText('Aarav Mehta')).toBeInTheDocument();
    });
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2 (21 users)')).toBeInTheDocument();

    // Pagination Next -> page 2
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(screen.getByText('Priya Nair')).toBeInTheDocument();
    });

    // Role & status filters
    fireEvent.change(screen.getByLabelText('Filter by role'), {
      target: { value: 'sales_rep' },
    });
    fireEvent.change(screen.getByLabelText('Filter by status'), {
      target: { value: 'true' },
    });
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(expect.stringContaining('role=sales_rep'));
      expect(getSpy).toHaveBeenCalledWith(expect.stringContaining('isActive=true'));
    });

    // Search
    fireEvent.change(screen.getByLabelText('Search users by name or email'), {
      target: { value: 'aarav' },
    });
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(expect.stringContaining('search=aarav'));
    });
  });

  it('creates a new user with client-side validation and clears password after creation', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { users: MOCK_USERS },
      meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        user: {
          id: 'u-new',
          name: 'Rohan Kulkarni',
          email: 'rohan@marketpulse.local',
          role: 'sales_manager',
          isActive: true,
        },
      },
    });

    renderAdminUsersPage();
    await waitFor(() => {
      expect(screen.getByText('Aarav Mehta')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '+ Create User' }));
    const dialog = screen.getByRole('dialog');

    // Empty submit triggers client-side validation
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create User' }));
    expect(within(dialog).getByText('Name is required.')).toBeInTheDocument();
    expect(within(dialog).getByText('Email is required.')).toBeInTheDocument();
    expect(within(dialog).getByText('Password is required.')).toBeInTheDocument();

    // Fill valid fields
    fireEvent.change(within(dialog).getByLabelText('Full Name'), {
      target: { value: 'Rohan Kulkarni' },
    });
    fireEvent.change(within(dialog).getByLabelText('Work Email'), {
      target: { value: 'rohan@marketpulse.local' },
    });
    fireEvent.change(within(dialog).getByLabelText('Temporary Password'), {
      target: { value: 'StrongTempPass#2026!' },
    });
    fireEvent.change(within(dialog).getByLabelText('Role'), {
      target: { value: 'sales_manager' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create User' }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/users', {
        name: 'Rohan Kulkarni',
        email: 'rohan@marketpulse.local',
        password: 'StrongTempPass#2026!',
        role: 'sales_manager',
      });
    });

    await waitFor(() => {
      expect(
        screen.getByText('User "Rohan Kulkarni" (Sales Manager) created successfully.')
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Re-opening modal shows empty password field
    fireEvent.click(screen.getByRole('button', { name: '+ Create User' }));
    expect(screen.getByLabelText('Temporary Password')).toHaveValue('');
  });

  it('updates role and activation with confirmation and explains last-active-Admin protection errors', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { users: MOCK_USERS },
      meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
    });
    const patchSpy = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValueOnce({
        data: { user: { ...MOCK_USERS[1], role: 'sales_manager' } },
      })
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: 'LAST_ADMIN_PROTECTED',
          message: 'Cannot deactivate or demote the last active Admin.',
        })
      );

    renderAdminUsersPage();
    await waitFor(() => {
      expect(screen.getByText('Aarav Mehta')).toBeInTheDocument();
    });

    // Self controls are disabled
    expect(screen.getByLabelText('Change role for Platform Admin')).toBeDisabled();

    // Change role for Aarav Mehta
    fireEvent.change(screen.getByLabelText('Change role for Aarav Mehta'), {
      target: { value: 'sales_manager' },
    });
    const roleDialog = screen.getByRole('dialog');
    expect(within(roleDialog).getByText('Confirm Role Change')).toBeInTheDocument();
    fireEvent.click(within(roleDialog).getByRole('button', { name: 'Update Role' }));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/users/u-rep-1', { role: 'sales_manager' });
    });

    // Deactivate Aarav Mehta triggers LAST_ADMIN_PROTECTED error from API
    const deactivateButtons = screen.getAllByRole('button', { name: 'Deactivate' });
    fireEvent.click(deactivateButtons[1]);

    const statusDialog = screen.getByRole('dialog');
    expect(within(statusDialog).getByText('Deactivate User Account')).toBeInTheDocument();
    fireEvent.click(within(statusDialog).getByRole('button', { name: 'Deactivate' }));

    await waitFor(() => {
      expect(within(statusDialog).getByRole('alert')).toHaveTextContent(
        'Cannot deactivate or demote the last active Admin. Assign another active Admin before demoting or deactivating this account.'
      );
    });
  });

  it('renders error retry state and empty state with filter reset', async () => {
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce({
        data: { users: [] },
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });

    renderAdminUsersPage();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByText('No users found')).toBeInTheDocument();
    });
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it('blocks non-Admin users from accessing /admin/users route and hides nav link', () => {
    for (const role of ['sales_manager', 'sales_rep', 'marketing_manager']) {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/admin/users']}>
          <AuthProvider
            initialUser={{
              id: `u-${role}`,
              name: 'Non Admin',
              email: `${role}@marketpulse.local`,
              role,
              isActive: true,
            }}
          >
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(screen.getByRole('heading', { name: 'Access Restricted' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'User Management' })).not.toBeInTheDocument();
      unmount();
    }
  });
});
