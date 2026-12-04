export const DATE_RANGE_OPTIONS = Object.freeze([
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: 'this_year', label: 'This Year (YTD)' },
  { value: 'custom', label: 'Custom Range' },
]);

export const LEAD_STATUS_LABELS = Object.freeze({
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  converted: 'Converted',
  lost: 'Lost',
});

export const LEAD_SOURCE_LABELS = Object.freeze({
  erp_enquiry: 'ERP Enquiry',
  campaign: 'Campaign',
  manual: 'Manual',
  outbound: 'Outbound',
});

export const INTENT_LEVEL_LABELS = Object.freeze({
  low: 'Low (0–39)',
  medium: 'Medium (40–69)',
  high: 'High (70–100)',
});

export const INTENT_LEVEL_COLORS = Object.freeze({
  low: '#64748B',
  medium: '#D97706',
  high: '#0F766E',
});

export const EVENT_TYPE_LABELS = Object.freeze({
  homepage_visit: 'Homepage Visit',
  product_visit: 'Product Visit',
  pricing_visit: 'Pricing Visit',
  brochure_download: 'Brochure Download',
  contact_submission: 'Contact Submission',
  repeated_visit: 'Repeated Visit',
});

export const CAMPAIGN_STATUS_LABELS = Object.freeze({
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  archived: 'Archived',
});

export const CHART_COLORS = Object.freeze({
  teal: '#0F766E',
  tealLight: '#14B8A6',
  sky: '#0284C7',
  amber: '#D97706',
  slate: '#475569',
  emerald: '#15803D',
  grid: '#E2E8F0',
  tick: '#64748B',
});

export function getScopeBadgeText(scope) {
  if (!scope) return '';
  if (scope.role === 'sales_rep') {
    return 'Scope: Owned Accounts & Assigned Leads';
  }
  if (scope.role === 'marketing_manager') {
    return 'Scope: All Accounts & Campaign-Attributed Leads';
  }
  return 'Scope: Platform-Wide';
}
