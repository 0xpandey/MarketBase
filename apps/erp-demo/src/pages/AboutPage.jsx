/**
 * NexusERP About page.
 */
export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto py-14 px-4 sm:px-6 space-y-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-erp-navy">
        About NexusERP
      </h1>
      <p className="text-[15px] leading-[24px] text-erp-slate">
        NexusERP builds operational software tailored for fine jewellery manufacturers, diamond
        sightholders, and multi-location wholesale distributors.
      </p>
      <div className="bg-erp-section border border-erp-border rounded-card p-6">
        <h2 className="text-[16px] font-semibold text-erp-navy">Implementation Philosophy</h2>
        <p className="mt-2 text-[14px] leading-[22px] text-erp-slate">
          Every deployment prioritizes auditability, deterministic weight reconciliation, and clean
          separation between workshop operations and financial controls.
        </p>
      </div>
    </div>
  );
}
