import { Link } from 'react-router-dom';
import { usePageActivityTracking } from '../tracking/usePageActivityTracking.js';

const TIERS = [
  {
    name: 'Growth',
    price: '$490',
    period: '/month',
    description: 'For single-facility jewellery workshops and boutique wholesalers.',
  },
  {
    name: 'Scale',
    price: '$1,190',
    period: '/month',
    description: 'For multi-branch manufacturers with karigar and vault workflows.',
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    description: 'Dedicated deployment, ERP integrations, and custom compliance reporting.',
  },
];

/**
 * NexusERP Pricing page.
 */
export function PricingPage() {
  usePageActivityTracking('pricing_visit', 'NexusERP — Pricing', '/pricing');

  return (
    <div className="max-w-6xl mx-auto py-14 px-4 sm:px-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-erp-navy">
        Transparent Enterprise Pricing
      </h1>
      <p className="mt-2 text-[15px] text-erp-slate max-w-2xl">
        Predictable plans aligned with your manufacturing units, vault locations, and user seats.
      </p>

      <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
        {TIERS.map((tier) => (
          <div
            key={tier.name}
            className="bg-erp-canvas border border-erp-border rounded-card p-6 flex flex-col justify-between"
          >
            <div>
              <h2 className="text-[16px] font-semibold text-erp-navy">{tier.name}</h2>
              <p className="mt-3 text-[28px] font-semibold text-erp-navy tabular-nums">
                {tier.price}
                {tier.period && (
                  <span className="text-[14px] font-normal text-erp-slate">{tier.period}</span>
                )}
              </p>
              <p className="mt-2 text-[14px] leading-[22px] text-erp-slate">{tier.description}</p>
            </div>
            <Link
              to="/contact"
              className="mt-6 inline-flex items-center justify-center h-9 px-4 rounded-card bg-erp-accent text-white text-[13px] font-medium hover:bg-erp-accentHover transition-colors"
            >
              Request Quote
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
