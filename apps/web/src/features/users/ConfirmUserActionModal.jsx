/**
 * Confirmation dialog for sensitive Admin user management actions
 * (role changes, account deactivation/activation).
 */
export function ConfirmUserActionModal({
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'primary',
  isSubmitting = false,
  error = '',
  onClose,
  onConfirm,
}) {
  const confirmButtonClass =
    tone === 'danger'
      ? 'bg-[#dc2626] hover:bg-[#b91c1c]'
      : 'bg-brand-primary hover:opacity-95';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-user-action-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
    >
      <div className="w-full max-w-[440px] rounded-modal border border-hairline bg-surface p-5 shadow-popover space-y-4">
        <div className="space-y-1.5">
          <h2
            id="confirm-user-action-title"
            className="text-[16px] leading-[22px] font-semibold text-ink-primary"
          >
            {title}
          </h2>
          <p className="text-[13px] leading-[18px] text-ink-secondary">{description}</p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] leading-[18px] text-[#991b1b]"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-9 px-3.5 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className={`h-9 px-4 rounded-control text-white text-[13px] font-medium disabled:opacity-50 ${confirmButtonClass}`}
          >
            {isSubmitting ? 'Saving...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
