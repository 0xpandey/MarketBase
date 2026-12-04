import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { AiAssistantDrawer } from '../features/ai/AiAssistantDrawer.jsx';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { useNotifications } from '../features/notifications/NotificationContext.jsx';
import {
  SYSTEM_NAV_ITEMS,
  WORKSPACE_NAV_ITEMS,
  canAccessRoles,
  getRoleLabel,
} from '../features/auth/roles.js';

function SidebarNav({ user, unreadCount, onNavigate }) {
  const visibleWorkspaceLinks = WORKSPACE_NAV_ITEMS.filter((item) =>
    canAccessRoles(user?.role, item.allowedRoles)
  );
  const visibleSystemLinks = SYSTEM_NAV_ITEMS.filter((item) =>
    canAccessRoles(user?.role, item.allowedRoles)
  );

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
          CRM
        </span>
      </div>

      <nav aria-label="Primary CRM Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="px-2 mb-2 text-[12px] leading-[16px] font-medium uppercase tracking-[0.04em] text-ink-muted">
            Workspace
          </p>
          <ul className="space-y-1">
            {visibleWorkspaceLinks.map((item) => (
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
                  {item.to === '/notifications' && unreadCount > 0 ? (
                    <span className="px-1.5 py-0.5 rounded-control bg-brand-primary text-white text-[11px] font-semibold tabular-nums">
                      {unreadCount}
                    </span>
                  ) : (
                    item.planned && (
                      <span className="text-[11px] font-normal text-ink-muted">Planned</span>
                    )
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
            {visibleSystemLinks.map((item) => (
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
                  {item.to === '/notifications' && unreadCount > 0 ? (
                    <span className="px-1.5 py-0.5 rounded-control bg-brand-primary text-white text-[11px] font-semibold tabular-nums">
                      {unreadCount}
                    </span>
                  ) : (
                    item.planned && (
                      <span className="text-[11px] font-normal text-ink-muted">Planned</span>
                    )
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      <div className="p-3 border-t border-hairline text-[12px] leading-[16px] text-ink-muted">
        <p className="font-medium text-ink-primary truncate">{user?.name || 'Signed-in User'}</p>
        <p className="text-[11.5px] text-ink-secondary truncate">{getRoleLabel(user?.role)}</p>
      </div>
    </div>
  );
}

/**
 * MarketPulse CRM Application Shell Layout (232px fixed sidebar >=1024px, drawer <1024px).
 */
export function AppLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { user, logout } = useAuth();
  const { unreadCount } = useNotifications();

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-[232px] shrink-0">
        <div className="sticky top-0 h-screen">
          <SidebarNav user={user} unreadCount={unreadCount} />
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
            <SidebarNav
              user={user}
              unreadCount={unreadCount}
              onNavigate={() => setMobileMenuOpen(false)}
            />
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
            <button
              type="button"
              onClick={() => setAiDrawerOpen(true)}
              className="inline-flex items-center justify-center h-8 px-2.5 gap-1.5 rounded-control border border-brand-primary/30 bg-brand-tint text-[12.5px] font-medium text-brand-primary hover:opacity-90"
            >
              AI Assistant
            </button>
            <Link
              to="/notifications"
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative inline-flex items-center justify-center h-8 px-2.5 gap-1.5 rounded-control border border-hairline bg-surface text-[12.5px] font-medium text-ink-secondary hover:bg-subtle hover:text-ink-primary"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                />
              </svg>
              {unreadCount > 0 && (
                <span
                  data-testid="header-unread-badge"
                  className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-brand-primary text-white text-[11px] font-semibold tabular-nums"
                >
                  {unreadCount}
                </span>
              )}
            </Link>
            <span className="hidden sm:inline-flex px-2.5 py-1 rounded-control border border-hairline bg-subtle text-[12px] font-medium text-ink-secondary">
              {getRoleLabel(user?.role)}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="h-8 px-3 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-60"
            >
              {isLoggingOut ? 'Signing out...' : 'Sign out'}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto p-4 md:p-5 xl:p-6">
          <Outlet />
        </main>
      </div>

      <AiAssistantDrawer
        isOpen={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        userRole={user?.role}
      />
    </div>
  );
}
