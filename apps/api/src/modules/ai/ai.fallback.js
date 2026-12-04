import { hasPermission, PERMISSIONS } from '../auth/permissions.js';

const KNOWN_INDUSTRY_ALIASES = [
  { pattern: /\bjeweller?y\b/i, value: 'Jewellery' },
  { pattern: /\bretail\b/i, value: 'Retail' },
  { pattern: /\bmanufacturing\b/i, value: 'Manufacturing' },
  { pattern: /\bhealthcare\b/i, value: 'Healthcare' },
  { pattern: /\bfinance\b/i, value: 'Finance' },
  { pattern: /\blogistics\b/i, value: 'Logistics' },
];

function detectIndustryFilter(question) {
  for (const entry of KNOWN_INDUSTRY_ALIASES) {
    if (entry.pattern.test(question)) {
      return entry.value;
    }
  }
  return undefined;
}

function formatEventLabel(eventType) {
  return String(eventType || 'activity').replace(/_/g, ' ');
}

function formatDateShort(value) {
  if (!value) return 'unknown date';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'unknown date';
  return date.toISOString().slice(0, 10);
}

/**
 * Rule-based deterministic Account Intelligence fallback.
 * Executes strictly through the approved RBAC-scoped read-only tools.
 *
 * @param {{
 *   question: string,
 *   actor: { id: string, role: string, isActive: boolean },
 *   executeTool: (name: string, args: Record<string, unknown>, actor: any) => Promise<{ data: any, citations: Array<any> }>
 * }} params
 */
export async function runDeterministicFallback({ question, actor, executeTool }) {
  const lower = question.toLowerCase();
  const industry = detectIndustryFilter(question);
  const toolsUsed = [];
  const citations = [];

  const wantsLeads = /\b(lead|leads|pipeline|deal|deals|follow-up|followup|enquiry|enquiries)\b/i.test(lower);
  const wantsTasks = /\b(task|tasks|due|overdue|today|schedule|todo)\b/i.test(lower);
  const wantsCompanies =
    Boolean(industry) ||
    /\b(compan|account|intent|contact|visit|pricing|brochure|today|priority|prioritise|prioritize)\b/i.test(
      lower
    ) ||
    (!wantsLeads && !wantsTasks);

  const lines = [];

  if (wantsCompanies) {
    const companyRes = await executeTool(
      'getHighIntentCompanies',
      { ...(industry ? { industry } : {}), limit: 5 },
      actor
    );
    toolsUsed.push('getHighIntentCompanies');
    citations.push(...(companyRes.citations || []));

    const companies = companyRes.data?.companies || [];
    if (companies.length === 0) {
      lines.push(
        industry
          ? `No authorized ${industry} companies were found in your current scope.`
          : 'No authorized companies were found in your current scope.'
      );
    } else {
      lines.push(
        industry
          ? `Top ${industry} accounts by buying intent (${companies.length} found):`
          : `Top accounts by buying intent (${companies.length} found):`
      );

      for (const company of companies.slice(0, 3)) {
        let activitySummary = '';
        try {
          const actRes = await executeTool(
            'getCompanyActivity',
            { companyId: company.id, limit: 3 },
            actor
          );
          if (!toolsUsed.includes('getCompanyActivity')) {
            toolsUsed.push('getCompanyActivity');
          }
          citations.push(...(actRes.citations || []));
          const acts = actRes.data?.activities || [];
          if (acts.length > 0) {
            const topSignals = acts
              .map((a) => `${formatEventLabel(a.eventType)} (+${a.pointsAwarded} pts)`)
              .join(', ');
            activitySummary = ` — Recent signals: ${topSignals}`;
          } else {
            activitySummary = ' — No recorded activity events yet';
          }
        } catch {
          activitySummary = '';
        }

        lines.push(
          `- ${company.name} (${company.industry}, ${company.country}): Intent ${company.intentScore}/100 (${company.intentLevel})${activitySummary}`
        );
      }
    }
  }

  if (wantsLeads || !wantsCompanies) {
    try {
      const leadsRes = await executeTool('getAssignedLeads', { limit: 5 }, actor);
      toolsUsed.push('getAssignedLeads');
      citations.push(...(leadsRes.citations || []));
      const leads = leadsRes.data?.leads || [];
      if (leads.length > 0) {
        lines.push('');
        lines.push(`Active leads in your scope (${leads.length} shown):`);
        for (const lead of leads.slice(0, 3)) {
          const companyLabel = lead.companyName ? ` (${lead.companyName})` : '';
          lines.push(`- ${lead.title}${companyLabel}: stage "${lead.status}", source "${lead.source}"`);
        }
      } else if (wantsLeads) {
        lines.push('');
        lines.push('No leads were found in your current authorized scope.');
      }
    } catch {
      // Omit leads section if unauthorized
    }
  }

  if (hasPermission(actor.role, PERMISSIONS.TASKS_READ) && (wantsTasks || wantsCompanies)) {
    try {
      const tasksRes = await executeTool('getUpcomingTasks', { daysAhead: 7, limit: 5 }, actor);
      toolsUsed.push('getUpcomingTasks');
      citations.push(...(tasksRes.citations || []));
      const tasks = tasksRes.data?.tasks || [];
      if (tasks.length > 0) {
        lines.push('');
        lines.push(`Upcoming or overdue tasks within 7 days (${tasks.length} shown):`);
        for (const task of tasks.slice(0, 3)) {
          const urgency = task.isOverdue ? 'OVERDUE' : task.isDueSoon ? 'DUE SOON' : `due ${formatDateShort(task.dueDate)}`;
          lines.push(`- ${task.title} [${task.priority} priority, ${urgency}]`);
        }
      } else if (wantsTasks) {
        lines.push('');
        lines.push('No open tasks are due within the next 7 days.');
      }
    } catch {
      // Omit tasks section if unauthorized
    }
  } else if (wantsTasks && !hasPermission(actor.role, PERMISSIONS.TASKS_READ)) {
    lines.push('');
    lines.push('Task details are not available for your role.');
  }

  const answer =
    lines.join('\n').trim() ||
    'No matching authorized CRM records were found for your question.';

  return {
    answer,
    citations,
    toolsUsed,
  };
}
