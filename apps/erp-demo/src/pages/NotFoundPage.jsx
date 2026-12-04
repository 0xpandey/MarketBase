import { Link } from 'react-router-dom';

/**
 * 404 Not Found page for NexusERP.
 */
export function NotFoundPage() {
  return (
    <div className="max-w-lg mx-auto py-16 px-4 text-center">
      <p className="text-[12px] font-medium uppercase tracking-[0.04em] text-erp-slate tabular-nums">
        404
      </p>
      <h1 className="mt-2 text-[24px] font-semibold text-erp-navy">Page not found</h1>
      <p className="mt-2 text-[14px] text-erp-slate">
        The page you requested could not be found on NexusERP.
      </p>
      <Link
        to="/"
        className="mt-5 inline-flex items-center justify-center h-9 px-4 rounded-card bg-erp-accent text-white text-[13px] font-medium hover:bg-erp-accentHover transition-colors"
      >
        Back to Home
      </Link>
    </div>
  );
}
