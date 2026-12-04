export const COMPANY_SIZES = Object.freeze(['small', 'medium', 'large', 'enterprise']);

export const COMPANY_SIZE_LABELS = Object.freeze({
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  enterprise: 'Enterprise',
});

export const COMPANY_STATUSES = Object.freeze(['prospect', 'customer', 'inactive']);

export const COMPANY_STATUS_LABELS = Object.freeze({
  prospect: 'Prospect',
  customer: 'Customer',
  inactive: 'Inactive',
});

export const COMPANY_STATUS_STYLES = Object.freeze({
  prospect: 'border-[#bfdbfe] bg-[#eff6ff] text-[#1e40af]',
  customer: 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]',
  inactive: 'border-[#cbd5e1] bg-[#f1f5f9] text-[#475569]',
});

export const INTENT_LEVEL_LABELS = Object.freeze({
  low: 'Low',
  medium: 'Medium',
  high: 'High',
});

export const INTENT_LEVEL_STYLES = Object.freeze({
  high: {
    badge: 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]',
    bar: 'bg-[#0f766e]',
  },
  medium: {
    badge: 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]',
    bar: 'bg-[#d97706]',
  },
  low: {
    badge: 'border-[#cbd5e1] bg-[#f1f5f9] text-[#475569]',
    bar: 'bg-[#94a3b8]',
  },
});

export const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return new Intl.NumberFormat('en-US').format(num);
}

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
