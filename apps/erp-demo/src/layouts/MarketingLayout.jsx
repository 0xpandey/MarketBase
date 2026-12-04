import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { DemoCompanySwitcher } from '../components/DemoCompanySwitcher.jsx';
import { DemoProvider } from '../tracking/DemoContext.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/product', label: 'Product' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/about', label: 'About' },
  { to: '/brochure', label: 'Brochure' },
];

/**
 * Responsive marketing website layout for NexusERP (visually distinct from the MarketPulse CRM).
 */
export function MarketingLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <DemoProvider>
      <div className="min-h-screen flex flex-col bg-erp-canvas text-erp-navy">
        {/* Demo Company Switcher & simulation notice bar */}
        <DemoCompanySwitcher />

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-erp-canvas/95 backdrop-blur border-b border-erp-border">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-card bg-erp-navy text-white text-[14px] font-semibold"
            >
              N
            </span>
            <div className="flex flex-col">
              <span className="text-[16px] font-semibold tracking-[-0.01em] text-erp-navy leading-tight">
                NexusERP
              </span>
              <span className="text-[11px] font-medium text-erp-gold leading-tight">
                Jewellery &amp; Manufacturing Suite
              </span>
            </div>
          </Link>

          {/* Desktop nav */}
          <nav aria-label="ERP Site Navigation" className="hidden md:flex items-center gap-6">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  [
                    'text-[14px] font-medium transition-colors',
                    isActive ? 'text-erp-accent' : 'text-erp-slate hover:text-erp-navy',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}
            <Link
              to="/contact"
              className="inline-flex items-center justify-center h-9 px-4 rounded-card bg-erp-accent text-white text-[13px] font-medium hover:bg-erp-accentHover transition-colors"
            >
              Contact Sales
            </Link>
          </nav>

          {/* Mobile toggle */}
          <button
            type="button"
            aria-label="Toggle site menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center h-9 w-9 rounded-control border border-erp-border text-erp-slate hover:bg-erp-section"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <nav
            aria-label="Mobile ERP Navigation"
            className="md:hidden border-t border-erp-border bg-erp-canvas px-4 py-3 space-y-2"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  [
                    'block py-2 px-2 rounded-control text-[14px] font-medium',
                    isActive ? 'bg-erp-section text-erp-accent' : 'text-erp-slate',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}
            <Link
              to="/contact"
              onClick={() => setMobileOpen(false)}
              className="block text-center py-2 px-4 rounded-card bg-erp-accent text-white text-[13px] font-medium"
            >
              Contact Sales
            </Link>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-erp-border bg-erp-section py-10 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="text-[14px] font-semibold text-erp-navy">NexusERP</p>
            <p className="text-[12px] text-erp-slate mt-1">
              B2B Jewellery &amp; Precision Manufacturing ERP — Local MarketPulse Demo Site
            </p>
          </div>
          <div className="flex flex-wrap gap-4 text-[13px] text-erp-slate">
            <Link to="/" className="hover:text-erp-navy">Home</Link>
            <Link to="/product" className="hover:text-erp-navy">Product</Link>
            <Link to="/pricing" className="hover:text-erp-navy">Pricing</Link>
            <Link to="/about" className="hover:text-erp-navy">About</Link>
            <Link to="/brochure" className="hover:text-erp-navy">Brochure</Link>
            <Link to="/contact" className="hover:text-erp-navy">Contact</Link>
          </div>
        </div>
      </footer>
    </div>
    </DemoProvider>
  );
}
