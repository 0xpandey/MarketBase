import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';

const WORKSPACE_LINKS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/companies', label: 'Companies', planned: true },
  { to: '/contacts', label: 'Contacts', planned: true },
  { to: '/leads', label: 'Leads', planned: true },
  { to: '/campaigns', label: 'Campaigns', planned: true },
  { to: '/analytics', label: 'Analytics', planned: true },
  { to: '/tasks', label: 'Tasks', planned: true },
];

const SYSTEM_LINKS = [
  { to: '/notifications', label: 'Notifications', planned: true },
  { to: '/settings', label: 'Settings', planned: true },
];

function SidebarNav({ onNavigate }) {
  return (
    <div className="flex h-full flex-col bg-surface border-r border-hairline">
      <div className="h-[52px] px-4 flex items-center justify-between border-b border-hairline">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 items-center justify-center rounded-control bg-brand-primary text-white text-[13px] font-semibold"
          >
            M
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink-primary">
            MarketPulse
          </span>
        </div>
        <span className="px-2 py-0.5 rounded-control border border-hairline bg-subtle text-[11.5px] font-medium text-ink-secondary">
          Shell
        </span>
      </div>

      <nav aria-label="Primary CRM Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="px-2 mb-2 text-[12px] leading-[16px] font-medium uppercase tracking-[0.04em] text-ink-muted">
            Workspace
          </p>
          <ul className="space-y-1">
            {WORKSPACE_LINKS.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    [
                      'flex items-center justify-between h-9 px-2.5 rounded-control text-[13px] leading-[18px] transition-colors',
                      isActive
                        ? 'bg-brand-tint text-brand-primary font-semibold border-l-[3px] border-brand-primary'
                        : 'text-ink-secondary font-medium hover:bg-subtle hover:text-ink-primary',
                    ].join(' ')
                  }
                >
                  <span>{item.label}</span>
                  {item.planned && (
                    <span className="text-[11px] font-normal text-ink-muted">Planned</span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>

        <div className="pt-4 border-t border-hairline">
          <p className="px-2 mb-2 text-[12px] leading-[16px] font-medium uppercase tracking-[0.04em] text-ink-muted">
            System
          </p>
          <ul className="space-y-1">
            {SYSTEM_LINKS.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    [
                      'flex items-center justify-between h-9 px-2.5 rounded-control text-[13px] leading-[18px] transition-colors',
                      isActive
                        ? 'bg-brand-tint text-brand-primary font-semibold border-l-[3px] border-brand-primary'
                        : 'text-ink-secondary font-medium hover:bg-subtle hover:text-ink-primary',
                    ].join(' ')
                  }
                >
                  <span>{item.label}</span>
                  {item.planned && (
                    <span className="text-[11px] font-normal text-ink-muted">Planned</span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      <div className="p-3 border-t border-hairline text-[12px] leading-[16px] text-ink-muted">
        Part 06 UI Foundation
      </div>
    </div>
  );
}

/**
 * MarketPulse CRM Application Shell Layout (232px fixed sidebar >=1024px, drawer <1024px).
 */
export function AppLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-[232px] shrink-0">
        <div className="sticky top-0 h-screen">
          <SidebarNav />
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-ink-primary/30"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-[232px] h-full shadow-popover">
            <SidebarNav onNavigate={() => setMobileMenuOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[52px] bg-surface border-b border-hairline px-4 md:px-5 xl:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden inline-flex items-center justify-center h-8 w-8 rounded-control border border-strong text-ink-secondary hover:bg-subtle"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <span className="text-[14px] font-medium text-ink-secondary">
              MarketPulse Workspace
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 rounded-control border border-hairline bg-subtle text-[12px] font-medium text-ink-secondary tabular-nums">
              API v1 Ready
            </span>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto p-4 md:p-5 xl:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
