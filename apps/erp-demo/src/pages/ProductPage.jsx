import { usePageActivityTracking } from '../tracking/usePageActivityTracking.js';

const MODULES = [
  { name: 'Finance & Metal Accounting', summary: 'Multi-currency, bullion rate locks, and automated tax ledgers.' },
  { name: 'Supply Chain & Vault Inventory', summary: 'Lot-level diamond grading, RFID tag support, and branch transfers.' },
  { name: 'Manufacturing & Karigar Orders', summary: 'BOM recipes, casting/setting stages, and wastage reconciliation.' },
  { name: 'Wholesale & Showroom Operations', summary: 'Approval memos, B2B order portals, and hallmarking compliance.' },
];

/**
 * NexusERP Product overview page.
 */
export function ProductPage() {
  usePageActivityTracking('product_visit', 'NexusERP — Product Modules', '/product');

  return (
    <div className="max-w-6xl mx-auto py-14 px-4 sm:px-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-erp-navy">
        NexusERP Platform Modules
      </h1>
      <p className="mt-2 text-[15px] text-erp-slate max-w-2xl">
        Modular architecture engineered for precision inventory control and end-to-end jewellery
        production visibility.
      </p>

      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
        {MODULES.map((mod) => (
          <div key={mod.name} className="bg-erp-section border border-erp-border rounded-card p-6">
            <h2 className="text-[16px] font-semibold text-erp-navy">{mod.name}</h2>
            <p className="mt-2 text-[14px] leading-[22px] text-erp-slate">{mod.summary}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
