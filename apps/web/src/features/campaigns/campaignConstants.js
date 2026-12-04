export const CAMPAIGN_CHANNELS = Object.freeze([
  'email',
  'linkedin',
  'webinar',
  'outbound',
  'multi_channel',
]);

export const CAMPAIGN_CHANNEL_LABELS = Object.freeze({
  email: 'Email',
  linkedin: 'LinkedIn',
  webinar: 'Webinar',
  outbound: 'Outbound',
  multi_channel: 'Multi-Channel',
});

export const CAMPAIGN_STATUSES = Object.freeze([
  'draft',
  'active',
  'paused',
  'completed',
  'archived',
]);

export const CAMPAIGN_STATUS_LABELS = Object.freeze({
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  archived: 'Archived',
});

export const CAMPAIGN_STATUS_STYLES = Object.freeze({
  draft: 'border-[#cbd5e1] bg-[#f1f5f9] text-[#475569]',
  active: 'border-[#bfdbfe] bg-[#eff6ff] text-[#1e40af]',
  paused: 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]',
  completed: 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]',
  archived: 'border-[#e2e8f0] bg-[#f8fafc] text-[#64748b]',
});

export const ALLOWED_CAMPAIGN_TRANSITIONS = Object.freeze({
  draft: ['active', 'archived'],
  active: ['paused', 'completed', 'archived'],
  paused: ['active', 'completed', 'archived'],
  completed: ['archived'],
  archived: [],
});

export const ENROLLMENT_STATUSES = Object.freeze([
  'targeted',
  'engaged',
  'converted',
  'excluded',
]);

export const ENROLLMENT_STATUS_LABELS = Object.freeze({
  targeted: 'Targeted',
  engaged: 'Engaged',
  converted: 'Converted',
  excluded: 'Excluded',
});

export const ENROLLMENT_STATUS_STYLES = Object.freeze({
  targeted: 'border-[#bfdbfe] bg-[#eff6ff] text-[#1e40af]',
  engaged: 'border-[#99f6e4] bg-brand-tint text-brand-primary',
  converted: 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]',
  excluded: 'border-[#cbd5e1] bg-[#f1f5f9] text-[#475569]',
});

export const CAMPAIGN_TRANSITION_LABELS = Object.freeze({
  active: 'Activate',
  paused: 'Pause',
  completed: 'Mark Completed',
  archived: 'Archive',
});

export function formatShortDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateInputValue(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}
