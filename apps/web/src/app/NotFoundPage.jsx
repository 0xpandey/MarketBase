import { Link } from 'react-router-dom';

/**
 * 404 Not Found view inside the CRM shell.
 */
export function NotFoundPage() {
  return (
    <div className="bg-surface border border-hairline rounded-card p-8 text-center max-w-lg mx-auto mt-10">
      <p className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted tabular-nums">
        404
      </p>
      <h1 className="mt-2 text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
        Page not found
      </h1>
      <p className="mt-2 text-[14px] leading-[20px] text-ink-secondary">
        The requested workspace route does not exist or has not been implemented yet.
      </p>
      <Link
        to="/dashboard"
        className="mt-5 inline-flex items-center justify-center h-9 px-4 rounded-card bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover transition-colors"
      >
        Return to Dashboard
      </Link>
    </div>
  );
}
