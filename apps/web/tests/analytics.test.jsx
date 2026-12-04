import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/App.jsx';
import * as analyticsApi from '../src/features/analytics/analyticsApi.js';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import { apiClient } from '../src/services/apiClient.js';

vi.mock('../src/features/analytics/analyticsApi.js', () => ({
  getAnalyticsOverview: vi.fn(),
  getAnalyticsLeads: vi.fn(),
  getAnalyticsIntent: vi.fn(),
  getAnalyticsCampaigns: vi.fn(),
  getAnalyticsActivities: vi.fn(),
}));

const ADMIN_USER = {
  id: '507f1f77bcf86cd799439011',
  name: 'Admin User',
  email: 'admin@marketpulse.local',
  role: 'admin',
  isActive: true,
};

const SALES_REP_USER = {
  id: '507f1f77bcf86cd799439013',
  name: 'Rohan Rep',
  email: 'rep@marketpulse.local',
  role: 'sales_rep',
  isActive: true,
};

const SAMPLE_OVERVIEW = {
  scope: { role: 'admin', companyScope: 'all', leadScope: 'all' },
  dateRange: {
    range: '30d',
    startDate: '2026-11-04T00:00:00.000Z',
    endDate: '2026-12-04T00:00:00.000Z',
    timezone: 'UTC',
    comparisonValid: true,
    comparisonReason: null,
    granularity: 'day',
  },
  kpis: {
    totalLeads: { value: 42, definition: 'All non-archived Leads.', isDateFiltered: false, deltaPercent: null },
    newLeads: { value: 12, definition: 'Leads created in range.', dateField: 'createdAt', isDateFiltered: true, deltaPercent: 20 },
    totalCompanies: { value: 18, definition: 'All non-archived Companies.', isDateFiltered: false, deltaPercent: null },
    highIntentCompanies: { value: 5, definition: 'Companies with intentScore >= 70.', isDateFiltered: false, deltaPercent: null },
    activeCampaigns: { value: 3, definition: 'Active campaigns.', isDateFiltered: false, deltaPercent: null },
    convertedLeads: { value: 4, definition: 'Converted leads in range.', dateField: 'convertedAt', isDateFiltered: true, deltaPercent: -10 },
  },
};

const SAMPLE_LEADS = {
  scope: { role: 'admin' },
  dateRange: { granularity: 'day' },
  byStatus: [
    { status: 'new', count: 10 },
    { status: 'contacted', count: 8 },
    { status: 'qualified', count: 6 },
    { status: 'proposal', count: 5 },
    { status: 'negotiation', count: 4 },
    { status: 'converted', count: 6 },
    { status: 'lost', count: 3 },
  ],
  bySource: [
    { source: 'erp_enquiry', count: 5 },
    { source: 'campaign', count: 4 },
    { source: 'manual', count: 2 },
    { source: 'outbound', count: 1 },
  ],
  creationTrend: [
    { period: '2026-12-01', totalCreated: 4, convertedCount: 1 },
    { period: '2026-12-02', totalCreated: 8, convertedCount: 2 },
  ],
  conversion: {
    totalLeadsInPeriod: 12,
    convertedLeadsInPeriod: 3,
    conversionRateInPeriod: 25,
    formula: '(Converted in period / Created in period) * 100',
  },
};

const SAMPLE_INTENT = {
  averageIntentScore: 62.5,
  totalCompanies: 18,
  distributionByLevel: [
    { level: 'low', count: 6 },
    { level: 'medium', count: 7 },
    { level: 'high', count: 5 },
  ],
  scoreDistribution: [
    { range: '0–19', count: 3 },
    { range: '20–39', count: 3 },
    { range: '40–59', count: 4 },
    { range: '60–79', count: 5 },
    { range: '80–100', count: 3 },
  ],
  topCompanies: [
    {
      id: 'comp1',
      name: 'Aura Jewels Pvt Ltd',
      industry: 'Jewellery',
      intentScore: 88,
      intentLevel: 'high',
    },
  ],
  activityContribution: [
    { eventType: 'pricing_visit', count: 4, totalPointsAwarded: 80 },
  ],
};

const SAMPLE_CAMPAIGNS = {
  byLifecycleStatus: [
    { status: 'draft', count: 1 },
    { status: 'active', count: 3 },
    { status: 'paused', count: 0 },
    { status: 'completed', count: 1 },
    { status: 'archived', count: 0 },
  ],
  summary: {
    targetedCompanies: 15,
    attributedLeads: 6,
    convertedAttributedLeads: 2,
  },
  campaigns: [
    {
      id: 'camp1',
      name: 'Q2 Diamond ABM',
      status: 'active',
      channel: 'email',
      targetedCompanies: 10,
      attributedLeads: 4,
      convertedAttributedLeads: 2,
    },
  ],
};

const SAMPLE_ACTIVITIES = {
  items: [
    {
      id: 'act1',
      eventType: 'pricing_visit',
      pointsAwarded: 20,
      occurredAt: '2026-12-03T10:00:00.000Z',
      company: { id: 'comp1', name: 'Aura Jewels Pvt Ltd', intentLevel: 'high', intentScore: 88 },
    },
  ],
  meta: { page: 1, limit: 10, total: 12, totalPages: 2 },
};

function renderAnalytics(user = ADMIN_USER) {
  vi.spyOn(apiClient, 'get').mockResolvedValue({
    success: true,
    data: { user },
  });

  return render(
    <MemoryRouter initialEntries={['/analytics']}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('CRM Analytics Dashboard UI (RTL)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    analyticsApi.getAnalyticsOverview.mockResolvedValue(SAMPLE_OVERVIEW);
    analyticsApi.getAnalyticsLeads.mockResolvedValue(SAMPLE_LEADS);
    analyticsApi.getAnalyticsIntent.mockResolvedValue(SAMPLE_INTENT);
    analyticsApi.getAnalyticsCampaigns.mockResolvedValue(SAMPLE_CAMPAIGNS);
    analyticsApi.getAnalyticsActivities.mockResolvedValue(SAMPLE_ACTIVITIES);
  });

  it('renders KPIs, charts, campaign metrics, and paginated recent activity', async () => {
    renderAnalytics(ADMIN_USER);

    expect(
      await screen.findByRole(
        'heading',
        { name: /Analytics & Business Intelligence/i },
        { timeout: 10000 }
      )
    ).toBeInTheDocument();

    expect(await screen.findByText('42')).toBeInTheDocument();
    expect(screen.getByText('Scope: Platform-Wide')).toBeInTheDocument();
    expect(screen.getByText('+20%')).toBeInTheDocument();
    expect(await screen.findByText('25%')).toBeInTheDocument();
    expect(await screen.findByText(/62.5 \/ 100/i)).toBeInTheDocument();
    expect(screen.getAllByText('Aura Jewels Pvt Ltd').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Q2 Diamond ABM').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Snapshot').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Created').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Converted').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Targeted Account Activities')).not.toBeInTheDocument();

    // Pagination Next button triggers page 2 fetch
    const nextBtn = screen.getByRole('button', { name: 'Next' });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(analyticsApi.getAnalyticsActivities).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, range: '30d' })
      );
    });
  }, 15000);

  it('supports date range switching, custom range validation, and Sales Rep scope badge', async () => {
    analyticsApi.getAnalyticsOverview.mockResolvedValue({
      ...SAMPLE_OVERVIEW,
      scope: { role: 'sales_rep', companyScope: 'owned_only', leadScope: 'assigned_only' },
    });

    renderAnalytics(SALES_REP_USER);

    expect(
      await screen.findByText('Scope: Owned Accounts & Assigned Leads')
    ).toBeInTheDocument();

    const select = screen.getByLabelText('Date Range');
    fireEvent.change(select, { target: { value: '7d' } });

    await waitFor(() => {
      expect(analyticsApi.getAnalyticsOverview).toHaveBeenCalledWith({ range: '7d' });
    });

    fireEvent.change(select, { target: { value: 'custom' } });
    const startInput = screen.getByLabelText('Start date');
    const endInput = screen.getByLabelText('End date');
    fireEvent.change(startInput, { target: { value: '2026-12-10' } });
    fireEvent.change(endInput, { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Start date must be on or before end date.'
    );
  });

  it('renders section error state with working retry and empty activity state', async () => {
    analyticsApi.getAnalyticsOverview.mockRejectedValueOnce(new Error('Overview timeout'));
    analyticsApi.getAnalyticsActivities.mockResolvedValueOnce({
      items: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });

    renderAnalytics(ADMIN_USER);

    expect(await screen.findByText('Overview timeout')).toBeInTheDocument();
    expect(
      await screen.findByText('No prospect activities recorded for the selected filters.')
    ).toBeInTheDocument();

    analyticsApi.getAnalyticsOverview.mockResolvedValueOnce(SAMPLE_OVERVIEW);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('42')).toBeInTheDocument();
    });
  });
});
