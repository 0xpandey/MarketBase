/**
 * NexusERP Brochure page (structural layout only; download tracking deferred to later part).
 */
export function BrochurePage() {
  return (
    <div className="max-w-4xl mx-auto py-14 px-4 sm:px-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-erp-navy">
        NexusERP 2026 Product &amp; Architecture Guide
      </h1>
      <p className="mt-2 text-[15px] text-erp-slate">
        Technical overview covering bullion reconciliation, karigar workflows, and ERP deployment.
      </p>

      <div className="mt-8 bg-erp-section border border-erp-border rounded-card p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-[16px] font-semibold text-erp-navy">
            NexusERP_2026_Overview.pdf
          </h2>
          <p className="mt-1 text-[13px] text-erp-slate">
            Edition 2026.1 — Jewellery Manufacturing &amp; Finance Suite
          </p>
        </div>
        <button
          type="button"
          disabled
          className="inline-flex items-center justify-center h-9 px-4 rounded-card bg-erp-accent/50 text-white text-[13px] font-medium cursor-not-allowed"
        >
          Brochure Download (Planned)
        </button>
      </div>
    </div>
  );
}
