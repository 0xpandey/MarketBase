import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { canAccessRoles } from './roles.js';

/**
 * Protects authenticated CRM routes, prevents flash of protected content during
 * session restoration, preserves the intended destination on redirect to `/login`,
 * and optionally enforces UI-level role visibility (`allowedRoles`).
 */
export function ProtectedRoute({ allowedRoles }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div
          role="status"
          aria-live="polite"
          className="bg-surface border border-hairline rounded-card px-5 py-4 text-[13.5px] font-medium text-ink-secondary"
        >
          Restoring session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && !canAccessRoles(user?.role, allowedRoles)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div
          role="alert"
          className="max-w-md w-full bg-surface border border-hairline rounded-card p-6 text-center space-y-3"
        >
          <h1 className="text-[18px] leading-[24px] font-semibold text-ink-primary">
            Access Restricted
          </h1>
          <p className="text-[13.5px] leading-[20px] text-ink-secondary">
            You do not have permission to view this page with your current role.
          </p>
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:opacity-95"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
