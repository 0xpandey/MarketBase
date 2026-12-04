import { STAGE_BADGE_CLASSES, STAGE_LABELS } from './leadConstants.js';

/**
 * Semantic pill badge for the 7 canonical MarketPulse lead stages.
 */
export function LeadStageBadge({ status }) {
  const label = STAGE_LABELS[status] || status || 'Unknown';
  const classes = STAGE_BADGE_CLASSES[status] || STAGE_BADGE_CLASSES.new;

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] leading-[16px] font-medium ${classes}`}
    >
      {label}
    </span>
  );
}
