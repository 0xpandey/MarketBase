import { useState } from 'react';
import { ApiClientError } from '../../services/apiClient.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { changePassword } from '../auth/authApi.js';
import { validatePasswordPolicy } from '../auth/passwordValidation.js';
import { getRoleLabel } from '../auth/roles.js';

function formatDateTime(value) {
  if (!value) {
    return 'Not recorded';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Not recorded';
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function mapServerValidationErrors(err) {
  const nextErrors = {};
  if (Array.isArray(err?.details)) {
    for (const item of err.details) {
      if (item?.field && item?.message && !nextErrors[item.field]) {
        nextErrors[item.field] = item.message;
      }
    }
  }
  return nextErrors;
}

/**
 * Authenticated user Profile & Password Settings page (`/settings`).
 * Accessible to all 4 approved roles.
 */
export function SettingsPage() {
  const { user, logout } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  function validateForm() {
    const errors = {};

    if (!currentPassword) {
      errors.currentPassword = 'Current password is required.';
    }

    const policyError = validatePasswordPolicy(newPassword, 'New password');
    if (policyError) {
      errors.newPassword = policyError;
    } else if (currentPassword && newPassword === currentPassword) {
      errors.newPassword = 'New password must be different from your current password.';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Password confirmation is required.';
    } else if (newPassword && confirmPassword !== newPassword) {
      errors.confirmPassword = 'Password confirmation does not match new password.';
    }

    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError('');
    setSuccessMessage('');

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = await changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setSuccessMessage(
        result?.message ||
          'Password updated successfully. All active sessions have been revoked. Please sign in again.'
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        const mapped = mapServerValidationErrors(err);
        if (Object.keys(mapped).length > 0) {
          setFieldErrors(mapped);
        }
        setSubmitError(err.message || 'Unable to update password. Please try again.');
      } else {
        setSubmitError(err?.message || 'Unable to update password. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSignInAgain() {
    setIsSigningOut(true);
    try {
      await logout();
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-ink-primary">
          Settings
        </h1>
        <p className="mt-1 text-[13.5px] leading-[20px] text-ink-secondary">
          Review your workspace profile and update your account password.
        </p>
      </div>

      {/* Profile section */}
      <section
        aria-labelledby="settings-profile-heading"
        className="bg-surface border border-hairline rounded-card p-5 sm:p-6 space-y-4"
      >
        <div className="border-b border-hairline pb-3">
          <h2
            id="settings-profile-heading"
            className="text-[16px] leading-[22px] font-semibold text-ink-primary"
          >
            Profile
          </h2>
          <p className="text-[12.5px] leading-[18px] text-ink-secondary">
            Account details managed by your organization administrator.
          </p>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13.5px]">
          <div className="space-y-1">
            <dt className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              Full Name
            </dt>
            <dd className="font-medium text-ink-primary">{user?.name || '—'}</dd>
          </div>

          <div className="space-y-1">
            <dt className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              Work Email
            </dt>
            <dd className="text-ink-primary">{user?.email || '—'}</dd>
          </div>

          <div className="space-y-1">
            <dt className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              Role
            </dt>
            <dd className="text-ink-primary">{getRoleLabel(user?.role)}</dd>
          </div>

          <div className="space-y-1">
            <dt className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              Account Status
            </dt>
            <dd>
              <span
                className={[
                  'inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium',
                  user?.isActive !== false
                    ? 'border-[#bbf7d0] bg-[#f0fdf4] text-[#166534]'
                    : 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b]',
                ].join(' ')}
              >
                {user?.isActive !== false ? 'Active' : 'Inactive'}
              </span>
            </dd>
          </div>

          <div className="space-y-1 sm:col-span-2">
            <dt className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              Last Login
            </dt>
            <dd className="text-ink-secondary tabular-nums">
              {formatDateTime(user?.lastLoginAt)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Change password section */}
      <section
        aria-labelledby="settings-password-heading"
        className="bg-surface border border-hairline rounded-card p-5 sm:p-6 space-y-4"
      >
        <div className="border-b border-hairline pb-3">
          <h2
            id="settings-password-heading"
            className="text-[16px] leading-[22px] font-semibold text-ink-primary"
          >
            Change Password
          </h2>
          <p className="text-[12.5px] leading-[18px] text-ink-secondary">
            Passwords must be 12 to 72 UTF-8 bytes. Updating your password signs out all active
            sessions and requires you to sign in again.
          </p>
        </div>

        {successMessage && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-control border border-[#bbf7d0] bg-[#f0fdf4] px-4 py-3 text-[13px] leading-[18px] text-[#166534] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <span>{successMessage}</span>
            <button
              type="button"
              onClick={handleSignInAgain}
              disabled={isSigningOut}
              className="shrink-0 h-8 px-3 rounded-control bg-brand-primary text-white text-[12.5px] font-medium hover:opacity-95 disabled:opacity-50"
            >
              {isSigningOut ? 'Signing out...' : 'Sign in again'}
            </button>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-[13px] leading-[18px] text-[#991b1b]"
          >
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4 max-w-md">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-current-password"
              className="block text-[13px] font-medium text-ink-primary"
            >
              Current Password
            </label>
            <div className="relative">
              <input
                id="settings-current-password"
                type={showCurrentPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.currentPassword)}
                className="w-full h-9 pl-3 pr-16 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((prev) => !prev)}
                aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 text-[12px] font-medium text-ink-secondary hover:text-ink-primary"
              >
                {showCurrentPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.currentPassword && (
              <p className="text-[12px] text-[#b91c1c]">{fieldErrors.currentPassword}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-new-password"
              className="block text-[13px] font-medium text-ink-primary"
            >
              New Password
            </label>
            <div className="relative">
              <input
                id="settings-new-password"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.newPassword)}
                className="w-full h-9 pl-3 pr-16 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 text-[12px] font-medium text-ink-secondary hover:text-ink-primary"
              >
                {showNewPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.newPassword && (
              <p className="text-[12px] text-[#b91c1c]">{fieldErrors.newPassword}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-confirm-password"
              className="block text-[13px] font-medium text-ink-primary"
            >
              Confirm New Password
            </label>
            <div className="relative">
              <input
                id="settings-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                className="w-full h-9 pl-3 pr-16 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword ? 'Hide confirm new password' : 'Show confirm new password'
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 text-[12px] font-medium text-ink-secondary hover:text-ink-primary"
              >
                {showConfirmPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.confirmPassword && (
              <p className="text-[12px] text-[#b91c1c]">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:opacity-95 disabled:opacity-50"
            >
              {isSubmitting ? 'Updating Password...' : 'Update Password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
