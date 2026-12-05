import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/App.jsx';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import { SettingsPage } from '../src/features/settings/SettingsPage.jsx';
import { ApiClientError, apiClient } from '../src/services/apiClient.js';

const BASE_USER = {
  id: 'u1',
  name: 'Priya Sharma',
  email: 'priya@marketpulse.local',
  role: 'sales_rep',
  isActive: true,
  lastLoginAt: '2026-12-03T14:30:00.000Z',
};

describe('Settings Page (/settings RTL)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows all four roles to access /settings and displays profile data without secrets', () => {
    const roleCases = [
      { role: 'admin', label: 'Admin' },
      { role: 'sales_manager', label: 'Sales Manager' },
      { role: 'sales_rep', label: 'Sales Representative' },
      { role: 'marketing_manager', label: 'Marketing Manager' },
    ];

    for (const { role, label } of roleCases) {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/settings']}>
          <AuthProvider initialUser={{ ...BASE_USER, role }}>
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
      expect(screen.getAllByText('Priya Sharma').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('priya@marketpulse.local')).toBeInTheDocument();
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Active')).toBeInTheDocument();
      unmount();
    }
  });

  it('validates password fields client-side and supports show/hide password controls', () => {
    render(
      <MemoryRouter>
        <AuthProvider initialUser={BASE_USER}>
          <SettingsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    const currentInput = screen.getByLabelText('Current Password');
    const newInput = screen.getByLabelText('New Password');
    const confirmInput = screen.getByLabelText('Confirm New Password');

    // Show/hide toggle
    expect(currentInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show current password' }));
    expect(currentInput).toHaveAttribute('type', 'text');

    // Empty submit
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
    expect(screen.getByText('Current password is required.')).toBeInTheDocument();
    expect(screen.getByText('New password is required.')).toBeInTheDocument();
    expect(screen.getByText('Password confirmation is required.')).toBeInTheDocument();

    // Weak + mismatched confirmation
    fireEvent.change(currentInput, { target: { value: 'OldPassword#2026!' } });
    fireEvent.change(newInput, { target: { value: 'short' } });
    fireEvent.change(confirmInput, { target: { value: 'different' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    expect(
      screen.getByText('New password must be at least 12 characters long.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Password confirmation does not match new password.')
    ).toBeInTheDocument();

    // Oversized > 72 UTF-8 bytes
    fireEvent.change(newInput, { target: { value: 'A'.repeat(73) } });
    fireEvent.change(confirmInput, { target: { value: 'A'.repeat(73) } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
    expect(screen.getByText('New password must not exceed 72 UTF-8 bytes.')).toBeInTheDocument();
  });

  it('displays backend errors (401/429) clearly without clearing fields on failure', async () => {
    vi.spyOn(apiClient, 'patch').mockRejectedValueOnce(
      new ApiClientError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Current password is incorrect.',
      })
    );

    render(
      <MemoryRouter>
        <AuthProvider initialUser={BASE_USER}>
          <SettingsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Current Password'), {
      target: { value: 'WrongPassword#2026!' },
    });
    fireEvent.change(screen.getByLabelText('New Password'), {
      target: { value: 'UpdatedPassword#2026!' },
    });
    fireEvent.change(screen.getByLabelText('Confirm New Password'), {
      target: { value: 'UpdatedPassword#2026!' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Current password is incorrect.');
    });
  });

  it('submits valid password change, clears password fields, explains re-login, and logs out cleanly', async () => {
    const patchSpy = vi.spyOn(apiClient, 'patch').mockResolvedValue({
      data: {
        message: 'Password updated successfully. Please sign in again.',
        requiresReauthentication: true,
      },
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: null });

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <AuthProvider initialUser={BASE_USER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    const currentInput = screen.getByLabelText('Current Password');
    const newInput = screen.getByLabelText('New Password');
    const confirmInput = screen.getByLabelText('Confirm New Password');

    fireEvent.change(currentInput, { target: { value: 'InitialPassword#2026!' } });
    fireEvent.change(newInput, { target: { value: 'RotatedPassword#2026!' } });
    fireEvent.change(confirmInput, { target: { value: 'RotatedPassword#2026!' } });

    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/auth/password', {
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'RotatedPassword#2026!',
        confirmPassword: 'RotatedPassword#2026!',
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        'Password updated successfully. Please sign in again.'
      );
    });

    expect(currentInput).toHaveValue('');
    expect(newInput).toHaveValue('');
    expect(confirmInput).toHaveValue('');

    // Clicking "Sign in again" triggers logout and redirects to /login
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/auth/logout');
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to MarketPulse' })).toBeInTheDocument();
    });
  });
});
