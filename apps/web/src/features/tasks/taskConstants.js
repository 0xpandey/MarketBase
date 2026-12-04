export const TASK_STATUSES = Object.freeze({
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
});

export const TASK_PRIORITIES = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
});

export const STATUS_LABELS = Object.freeze({
  [TASK_STATUSES.PENDING]: 'Pending',
  [TASK_STATUSES.IN_PROGRESS]: 'In Progress',
  [TASK_STATUSES.COMPLETED]: 'Completed',
});

export const PRIORITY_LABELS = Object.freeze({
  [TASK_PRIORITIES.LOW]: 'Low',
  [TASK_PRIORITIES.MEDIUM]: 'Medium',
  [TASK_PRIORITIES.HIGH]: 'High',
});

export const PRIORITY_BADGE_CLASSES = Object.freeze({
  [TASK_PRIORITIES.LOW]: 'border-hairline bg-subtle text-ink-secondary',
  [TASK_PRIORITIES.MEDIUM]: 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]',
  [TASK_PRIORITIES.HIGH]: 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b]',
});

export const STATUS_BADGE_CLASSES = Object.freeze({
  [TASK_STATUSES.PENDING]: 'border-hairline bg-subtle text-ink-secondary',
  [TASK_STATUSES.IN_PROGRESS]: 'border-[#99f6e4] bg-brand-tint text-brand-primary',
  [TASK_STATUSES.COMPLETED]: 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]',
});

export const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export function formatDueDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDateTimeLocalValue(value) {
  const date = value ? new Date(value) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}
