/**
 * Minimal CRM workspace shell view for Part 06 demonstrating the Warm Slate & Deep Signal Teal design system.
 */
export function ShellDashboardPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
            Workspace Foundation
          </h1>
          <p className="mt-1 text-[14px] leading-[20px] text-ink-secondary">
            MarketPulse B2B revenue intelligence application shell.
          </p>
        </div>
        <span className="inline-flex items-center self-start px-3 h-9 rounded-card bg-brand-primary text-white text-[13px] font-medium">
          Deep Signal Teal
        </span>
      </div>

      <section
        aria-label="Design System Overview"
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
      >
        <div className="bg-surface border border-hairline rounded-card p-5">
          <h2 className="text-[15px] leading-[22px] font-semibold tracking-[-0.01em] text-ink-primary">
            Visual Tokens
          </h2>
          <p className="mt-1.5 text-[13px] leading-[18px] text-ink-secondary">
            Warm Slate canvas (<code className="text-ink-primary">#F6F7F9</code>), crisp surfaces (
            <code className="text-ink-primary">#FFFFFF</code>), and{' '}
            <code className="text-ink-primary">1px</code> structural borders (
            <code className="text-ink-primary">#E2E8F0</code>).
          </p>
        </div>

        <div className="bg-surface border border-hairline rounded-card p-5">
          <h2 className="text-[15px] leading-[22px] font-semibold tracking-[-0.01em] text-ink-primary">
            Typography &amp; Numerals
          </h2>
          <p className="mt-1.5 text-[13px] leading-[18px] text-ink-secondary">
            Inter UI typography with mandatory <code className="text-ink-primary">tabular-nums</code>{' '}
            alignment:
          </p>
          <p className="mt-2 text-[24px] leading-[32px] font-semibold tracking-[-0.02em] text-ink-primary tabular-nums">
            00 / 100
          </p>
        </div>

        <div className="bg-surface border border-hairline rounded-card p-5">
          <h2 className="text-[15px] leading-[22px] font-semibold tracking-[-0.01em] text-ink-primary">
            Module Readiness
          </h2>
          <p className="mt-1.5 text-[13px] leading-[18px] text-ink-secondary">
            Authentication, RBAC, and CRM domain modules will be enabled in subsequent phases.
          </p>
        </div>
      </section>
    </div>
  );
}
