import { useState } from 'react';
import { validatePasswordPolicy } from '../auth/passwordValidation.js';
import { ALL_ACTIVE_ROLES, ROLE_LABELS, USER_ROLES } from '../auth/roles.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Modal form for Admin-controlled user provisioning (`POST /api/v1/users`).
 * Never retains password values after close or successful creation.
 */
export function CreateUserModal({
  isSubmitting = false,
  serverError = '',
  serverFieldErrors = {},
  onClose,
  onSubmit,
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState(USER_ROLES.SALES_REP);
  const [fieldErrors, setFieldErrors] = useState({});

  function validateForm() {
    const errors = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName) {
      errors.name = 'Name is required.';
    } else if (trimmedName.length > 100) {
      errors.name = 'Name must be at most 100 characters.';
    }

    if (!trimmedEmail) {
      errors.email = 'Email is required.';
    } else if (trimmedEmail.length > 254 || !EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address.';
    }

    const passwordError = validatePasswordPolicy(password, 'Password');
    if (passwordError) {
      errors.password = passwordError;
    }

    if (!ALL_ACTIVE_ROLES.includes(role)) {
      errors.role = 'Select a valid role.';
    }

    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    const ok = await onSubmit({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      role,
    });

    if (ok) {
      setName('');
      setEmail('');
      setPassword('');
      setShowPassword(false);
    }
  }

  function handleClose() {
    setPassword('');
    setShowPassword(false);
    onClose();
  }

  const mergedErrors = { ...serverFieldErrors, ...fieldErrors };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-user-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
    >
      <div className="w-full max-w-[460px] rounded-modal border border-hairline bg-surface p-5 sm:p-6 shadow-popover space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="create-user-modal-title"
              className="text-[16px] leading-[22px] font-semibold text-ink-primary"
            >
              Create User
            </h2>
            <p className="mt-0.5 text-[12.5px] leading-[18px] text-ink-secondary">
              Provision a new MarketPulse account with an approved role.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close create user dialog"
            className="h-7 w-7 rounded-control text-ink-secondary hover:bg-subtle hover:text-ink-primary disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        {serverError && (
          <div
            role="alert"
            className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] text-[#991b1b]"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="create-user-name" className="block text-[13px] font-medium text-ink-primary">
              Full Name
            </label>
            <input
              id="create-user-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Aarav Mehta"
              aria-invalid={Boolean(mergedErrors.name)}
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            />
            {mergedErrors.name && <p className="text-[12px] text-[#b91c1c]">{mergedErrors.name}</p>}
          </div>

          <div className="space-y-1">
            <label htmlFor="create-user-email" className="block text-[13px] font-medium text-ink-primary">
              Work Email
            </label>
            <input
              id="create-user-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. aarav@marketpulse.local"
              aria-invalid={Boolean(mergedErrors.email)}
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            />
            {mergedErrors.email && (
              <p className="text-[12px] text-[#b91c1c]">{mergedErrors.email}</p>
            )}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="create-user-password"
              className="block text-[13px] font-medium text-ink-primary"
            >
              Temporary Password
            </label>
            <div className="relative">
              <input
                id="create-user-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(mergedErrors.password)}
                className="w-full h-9 pl-3 pr-16 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 text-[12px] font-medium text-ink-secondary hover:text-ink-primary"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            <p className="text-[11.5px] text-ink-muted">12 to 72 UTF-8 bytes.</p>
            {mergedErrors.password && (
              <p className="text-[12px] text-[#b91c1c]">{mergedErrors.password}</p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="create-user-role" className="block text-[13px] font-medium text-ink-primary">
              Role
            </label>
            <select
              id="create-user-role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              aria-invalid={Boolean(mergedErrors.role)}
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            >
              {ALL_ACTIVE_ROLES.map((roleKey) => (
                <option key={roleKey} value={roleKey}>
                  {ROLE_LABELS[roleKey]}
                </option>
              ))}
            </select>
            {mergedErrors.role && <p className="text-[12px] text-[#b91c1c]">{mergedErrors.role}</p>}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="h-9 px-3.5 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:opacity-95 disabled:opacity-50"
            >
              {isSubmitting ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
