import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CHART_COLORS,
  INTENT_LEVEL_COLORS,
  INTENT_LEVEL_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_LABELS,
} from './analyticsConstants.js';

function ChartCard({ title, subtitle, empty, emptyMessage, children, summaryRows, summaryHeaders }) {
  return (
    <figure className="bg-surface border border-hairline rounded-card p-4 flex flex-col">
      <div className="mb-3">
        <figcaption className="text-[14px] font-semibold text-ink-primary">{title}</figcaption>
        {subtitle && <p className="text-[12px] text-ink-muted mt-0.5">{subtitle}</p>}
      </div>

      {empty ? (
        <div className="h-[240px] flex items-center justify-center rounded-control bg-subtle/50 border border-dashed border-hairline text-[13px] text-ink-muted px-4 text-center">
          {emptyMessage || 'No data available for the selected range.'}
        </div>
      ) : (
        <>
          <div className="h-[240px] w-full min-w-0" aria-hidden="true">
            {children}
          </div>
          {summaryRows && summaryHeaders && (
            <table className="sr-only">
              <caption>{title}</caption>
              <thead>
                <tr>
                  {summaryHeaders.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summaryRows.map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </figure>
  );
}

export function LeadStatusChart({ data = [] }) {
  const chartData = data.map((d) => ({
    name: LEAD_STATUS_LABELS[d.status] || d.status,
    count: d.count,
  }));
  const hasAny = chartData.some((d) => d.count > 0);

  return (
    <ChartCard
      title="Lead Pipeline by Status (Current Snapshot)"
      subtitle="Current stage distribution of all non-archived leads (not date-filtered)"
      empty={!hasAny}
      emptyMessage="No leads in your scope yet."
      summaryHeaders={['Status', 'Leads']}
      summaryRows={chartData.map((d) => [d.name, d.count])}
    >
      <ResponsiveContainer width="100%" height={240} minWidth={200}>
        <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 16, left: 16, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: CHART_COLORS.tick }} />
          <YAxis
            type="category"
            dataKey="name"
            width={88}
            tick={{ fontSize: 11, fill: CHART_COLORS.slate }}
          />
          <Tooltip />
          <Bar dataKey="count" name="Leads" fill={CHART_COLORS.teal} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function LeadSourceChart({ data = [] }) {
  const chartData = data.map((d) => ({
    name: LEAD_SOURCE_LABELS[d.source] || d.source,
    count: d.count,
  }));
  const hasAny = chartData.some((d) => d.count > 0);

  return (
    <ChartCard
      title="Lead Distribution by Source"
      subtitle="Leads created in the selected date range grouped by acquisition source"
      empty={!hasAny}
      emptyMessage="No leads created in the selected date range."
      summaryHeaders={['Source', 'Leads']}
      summaryRows={chartData.map((d) => [d.name, d.count])}
    >
      <ResponsiveContainer width="100%" height={240} minWidth={200}>
        <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART_COLORS.slate }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: CHART_COLORS.tick }} />
          <Tooltip />
          <Bar dataKey="count" name="Leads" fill={CHART_COLORS.sky} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function LeadTrendChart({ data = [], granularity = 'day' }) {
  const hasAny = data.length > 0;

  return (
    <ChartCard
      title="Lead Creation Trend"
      subtitle={`New vs. converted leads grouped by ${granularity === 'month' ? 'month' : 'day'} (UTC)`}
      empty={!hasAny}
      emptyMessage="No lead creation activity in the selected date range."
      summaryHeaders={['Period', 'Created', 'Converted']}
      summaryRows={data.map((d) => [d.period, d.totalCreated, d.convertedCount])}
    >
      <ResponsiveContainer width="100%" height={240} minWidth={200}>
        <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
          <XAxis dataKey="period" tick={{ fontSize: 11, fill: CHART_COLORS.tick }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: CHART_COLORS.tick }} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Area
            type="monotone"
            dataKey="totalCreated"
            name="Created Leads"
            stroke={CHART_COLORS.teal}
            fill={CHART_COLORS.teal}
            fillOpacity={0.14}
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="convertedCount"
            name="Converted Leads"
            stroke={CHART_COLORS.emerald}
            fill={CHART_COLORS.emerald}
            fillOpacity={0.18}
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function IntentLevelChart({ data = [] }) {
  const chartData = data.map((d) => ({
    level: d.level,
    name: INTENT_LEVEL_LABELS[d.level] || d.level,
    count: d.count,
  }));
  const hasAny = chartData.some((d) => d.count > 0);

  return (
    <ChartCard
      title="Company Intent Tiers (Current Snapshot)"
      subtitle="Current stored Company.intentLevel (not historical; Low 0–39, Medium 40–69, High 70–100)"
      empty={!hasAny}
      emptyMessage="No active companies in your scope."
      summaryHeaders={['Intent Tier', 'Companies']}
      summaryRows={chartData.map((d) => [d.name, d.count])}
    >
      <ResponsiveContainer width="100%" height={240} minWidth={200}>
        <PieChart>
          <Pie
            data={chartData}
            dataKey="count"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={52}
            outerRadius={82}
            paddingAngle={2}
          >
            {chartData.map((entry) => (
              <Cell
                key={entry.level}
                fill={INTENT_LEVEL_COLORS[entry.level] || CHART_COLORS.slate}
              />
            ))}
          </Pie>
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function IntentScoreHistogramChart({ data = [] }) {
  const hasAny = data.some((d) => d.count > 0);

  return (
    <ChartCard
      title="Intent Score Distribution (Current Snapshot)"
      subtitle="Current stored Company.intentScore across 20-point buckets (not historical)"
      empty={!hasAny}
      emptyMessage="No active companies in your scope."
      summaryHeaders={['Score Bucket', 'Companies']}
      summaryRows={data.map((d) => [d.range, d.count])}
    >
      <ResponsiveContainer width="100%" height={240} minWidth={200}>
        <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
          <XAxis dataKey="range" tick={{ fontSize: 11, fill: CHART_COLORS.slate }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: CHART_COLORS.tick }} />
          <Tooltip />
          <Bar dataKey="count" name="Companies" fill={CHART_COLORS.teal} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function CampaignComparisonChart({ data = [] }) {
  const hasAny = data.length > 0;

  return (
    <ChartCard
      title="Campaign Funnel Comparison"
      subtitle="Current targeted companies vs. attributed & converted leads created in range"
      empty={!hasAny}
      emptyMessage="No non-archived campaigns available."
      summaryHeaders={['Campaign', 'Targeted Companies', 'Attributed Leads', 'Converted Leads']}
      summaryRows={data.map((c) => [
        c.name,
        c.targetedCompanies,
        c.attributedLeads,
        c.convertedAttributedLeads,
      ])}
    >
      <ResponsiveContainer width="100%" height={240} minWidth={200}>
        <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: CHART_COLORS.slate }}
            interval={0}
            tickFormatter={(v) => (v.length > 14 ? `${v.slice(0, 14)}…` : v)}
          />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: CHART_COLORS.tick }} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar
            dataKey="targetedCompanies"
            name="Targeted Companies"
            fill={CHART_COLORS.slate}
            radius={[4, 4, 0, 0]}
          />
          <Bar
            dataKey="attributedLeads"
            name="Attributed Leads"
            fill={CHART_COLORS.sky}
            radius={[4, 4, 0, 0]}
          />
          <Bar
            dataKey="convertedAttributedLeads"
            name="Converted Leads"
            fill={CHART_COLORS.teal}
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
