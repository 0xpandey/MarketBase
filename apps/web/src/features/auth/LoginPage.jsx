import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiClientError } from '../../services/apiClient.js';
import { useAuth } from './AuthContext.jsx';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * MarketPulse CRM Sign-In Page (Warm Slate & Deep Signal Teal design system).
 */
export function LoginPage() {
  const { isAuthenticated, isLoading, sessionError, clearSessionError, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const rawFrom = location.state?.from?.pathname;
  const redirectTo = rawFrom && rawFrom !== '/login' ? rawFrom : '/dashboard';

  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
        <div
          role="status"
          aria-live="polite"
          className="text-[14px] font-medium text-ink-secondary"
        >
          Checking session...
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  function validateForm() {
    const errors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = 'Email is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address.';
    }

    if (!password) {
      errors.password = 'Password is required.';
    }

    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    clearSessionError();
    setSubmitError(null);

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      await login({ email: email.trim(), password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Unable to sign in. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const activeBannerError = submitError || sessionError;

  return (
    <div className="min-h-screen bg-canvas flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-[400px] bg-surface border border-hairline rounded-card p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2.5 mb-6">
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 items-center justify-center rounded-control bg-brand-primary text-white text-[14px] font-semibold"
          >
            M
          </span>
          <div>
            <h1 className="text-[18px] leading-[24px] font-semibold tracking-[-0.015em] text-ink-primary">
              Sign in to MarketPulse
            </h1>
            <p className="text-[12.5px] leading-[18px] text-ink-secondary">
              B2B Sales &amp; Marketing Intelligence
            </p>
          </div>
        </div>

        {activeBannerError && (
          <div
            role="alert"
            className="mb-5 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] leading-[18px] text-red-800"
          >
            {activeBannerError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-[13px] leading-[18px] font-medium text-ink-primary mb-1.5"
            >
              Work Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              placeholder="name@company.com"
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/25 focus:border-brand-primary"
            />
            {fieldErrors.email && (
              <p id="login-email-error" className="mt-1 text-[12px] text-red-700">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-[13px] leading-[18px] font-medium text-ink-primary mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                placeholder="Enter your password"
                className="w-full h-9 pl-3 pr-16 rounded-control border border-strong bg-surface text-[13.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/25 focus:border-brand-primary"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[12px] font-medium text-ink-secondary hover:text-ink-primary"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.password && (
              <p id="login-password-error" className="mt-1 text-[12px] text-red-700">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-9 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:opacity-95 disabled:opacity-60 transition-opacity"
          >
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="mt-5 pt-4 border-t border-hairline text-[12px] leading-[16px] text-ink-muted text-center">
          Contact your Admin for account access.
        </p>
      </div>
    </div>
  );
}
