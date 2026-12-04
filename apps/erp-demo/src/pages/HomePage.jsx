import { Link } from 'react-router-dom';
import { usePageActivityTracking } from '../tracking/usePageActivityTracking.js';

const PILLARS = [
  {
    title: 'Bullion & Stone Inventory',
    description:
      'Track carat weight, hallmark batch numbers, melting loss, and multi-warehouse vault stock in real time.',
  },
  {
    title: 'Karigar & Job-Work Ledger',
    description:
      'Manage issue/receipt vouchers, wastage tolerances, and stage-wise manufacturing orders across workshops.',
  },
  {
    title: 'Finance & GST Compliance',
    description:
      'Automated metal-rate valuation, wholesale invoicing, multi-branch accounting, and audit-ready ledgers.',
  },
];

/**
 * NexusERP Home landing page.
 */
export function HomePage() {
  usePageActivityTracking('homepage_visit', 'NexusERP — Home', '/');

  return (
    <div>
      <section className="bg-erp-section border-b border-erp-border py-16 sm:py-20 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto max-w-3xl">
          <span className="inline-flex items-center px-2.5 py-1 rounded-control bg-erp-goldTint border border-amber-200 text-[12px] font-medium text-erp-gold">
            Built for Jewellery Manufacturers &amp; Wholesalers
          </span>
          <h1 className="mt-4 text-[32px] sm:text-[40px] leading-[1.15] font-semibold tracking-[-0.02em] text-erp-navy">
            Unified Finance, Inventory &amp; Jewellery Manufacturing ERP
          </h1>
          <p className="mt-4 text-[16px] leading-[26px] text-erp-slate">
            NexusERP connects bullion procurement, karigar job-work tracking, showroom POS, and
            financial accounting in one deterministic system of record.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/pricing"
              className="inline-flex items-center justify-center h-10 px-5 rounded-card bg-erp-accent text-white text-[14px] font-medium hover:bg-erp-accentHover transition-colors"
            >
              View Pricing
            </Link>
            <Link
              to="/brochure"
              className="inline-flex items-center justify-center h-10 px-5 rounded-card bg-erp-canvas border border-erp-border text-erp-navy text-[14px] font-medium hover:bg-erp-section transition-colors"
            >
              Product Brochure
            </Link>
          </div>
        </div>
      </section>

      <section className="py-14 sm:py-16 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-erp-navy">
            Core Platform Capabilities
          </h2>
          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            {PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="bg-erp-canvas border border-erp-border rounded-card p-6"
              >
                <h3 className="text-[16px] font-semibold text-erp-navy">{pillar.title}</h3>
                <p className="mt-2 text-[14px] leading-[22px] text-erp-slate">
                  {pillar.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
