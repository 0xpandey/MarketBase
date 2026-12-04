export const LEAD_STAGES = Object.freeze([
  'new',
  'contacted',
  'qualified',
  'proposal',
  'negotiation',
  'converted',
  'lost',
]);

export const STAGE_LABELS = Object.freeze({
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  converted: 'Converted',
  lost: 'Lost',
});

export const ALLOWED_TRANSITIONS = Object.freeze({
  new: ['contacted', 'qualified', 'lost'],
  contacted: ['qualified', 'proposal', 'lost'],
  qualified: ['proposal', 'negotiation', 'lost'],
  proposal: ['negotiation', 'converted', 'lost'],
  negotiation: ['converted', 'lost'],
  converted: [],
  lost: [],
});

export const LEAD_SOURCES = Object.freeze([
  'erp_enquiry',
  'campaign',
  'manual',
  'outbound',
]);

export const SOURCE_LABELS = Object.freeze({
  erp_enquiry: 'ERP Enquiry',
  campaign: 'Campaign',
  manual: 'Manual',
  outbound: 'Outbound',
});

export const STAGE_BADGE_CLASSES = Object.freeze({
  new: 'bg-subtle text-ink-secondary border-hairline',
  contacted: 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]',
  qualified: 'bg-[#fffbeb] text-[#92400e] border-[#fde68a]',
  proposal: 'bg-brand-tint text-brand-primary border-[#99f6e4]',
  negotiation: 'bg-[#f0fdf4] text-[#166534] border-[#bbf7d0]',
  converted: 'bg-[#ecfdf5] text-[#065f46] border-[#a7f3d0]',
  lost: 'bg-[#fef2f2] text-[#991b1b] border-[#fecaca]',
});

export const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

export function formatCurrency(value) {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(numeric);
}

export function formatShortDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
