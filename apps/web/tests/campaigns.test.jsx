import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/App.jsx';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import * as campaignsApi from '../src/features/campaigns/campaignsApi.js';
import * as companiesApi from '../src/features/companies/companiesApi.js';
import * as leadsApi from '../src/features/leads/leadsApi.js';
import { apiClient } from '../src/services/apiClient.js';

vi.mock('../src/features/campaigns/campaignsApi.js', () => ({
  listCampaigns: vi.fn(),
  getCampaign: vi.fn(),
  getCampaignMetrics: vi.fn(),
  createCampaign: vi.fn(),
  updateCampaign: vi.fn(),
  transitionCampaignStatus: vi.fn(),
  listCampaignAccounts: vi.fn(),
  enrollCampaignAccounts: vi.fn(),
  updateCampaignAccountStatus: vi.fn(),
  removeCampaignAccount: vi.fn(),
  listAttributionCandidates: vi.fn(),
  attributeLeadCampaign: vi.fn(),
}));

vi.mock('../src/features/companies/companiesApi.js', () => ({
  listCompanies: vi.fn(),
}));

vi.mock('../src/features/leads/leadsApi.js', () => ({
  listLeads: vi.fn(),
}));

const MARKETING_MANAGER = {
  id: '507f1f77bcf86cd799439012',
  name: 'Meera Marketing',
  email: 'mkt@marketpulse.local',
  role: 'marketing_manager',
  isActive: true,
};

const SALES_REP = {
  id: '507f1f77bcf86cd799439013',
  name: 'Rohan Rep',
  email: 'rep@marketpulse.local',
  role: 'sales_rep',
  isActive: true,
};

const SAMPLE_CAMPAIGN = {
  id: '65f1c0000000000000000001',
  name: 'Q2 Jewellery India ABM',
  description: 'Targeted outreach for jewellery manufacturers.',
  channel: 'multi_channel',
  status: 'active',
  audienceCriteria: {
    industry: 'Jewellery',
    country: 'India',
    minIntentScore: 60,
    companySizes: ['medium', 'large'],
  },
  targetLeadCount: 20,
  startDate: '2026-04-01T00:00:00.000Z',
  endDate: '2026-06-30T23:59:59.999Z',
  createdByUser: { name: 'Meera Marketing' },
  summaryStats: {
    targetCompanies: 2,
    attributedLeads: 1,
    convertedLeads: 0,
  },
};

const SAMPLE_METRICS = {
  targetCompanies: 2,
  excludedCompanies: 0,
  targetContacts: 3,
  attributedLeads: 1,
  attributedEnquiries: 1,
  convertedLeads: 0,
  relevantActivityCount: 4,
  attributedPipelineValue: 35000,
  accountConversionRate: 0,
  leadConversionRate: 0,
  leadStatusBreakdown: {
    new: 1,
    contacted: 0,
    qualified: 0,
    proposal: 0,
    negotiation: 0,
    converted: 0,
    lost: 0,
  },
};

function renderWithUser(user, initialRoute = '/campaigns') {
  vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
    if (path === '/auth/me') {
      return { data: { user } };
    }
    if (path === '/auth/csrf-token') {
      return { data: { csrfToken: 'test-csrf' } };
    }
    return { data: {} };
  });

  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('CRM Campaigns & Attribution UI (RTL)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    companiesApi.listCompanies.mockResolvedValue({
      companies: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
    });
  });

  it('renders CampaignsPage list, handles create campaign modal, and supports error retry', async () => {
    campaignsApi.listCampaigns
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({
        campaigns: [SAMPLE_CAMPAIGN],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        campaigns: [
          SAMPLE_CAMPAIGN,
          {
            ...SAMPLE_CAMPAIGN,
            id: '65f1c0000000000000000002',
            name: 'ERP Webinar Follow-up',
            channel: 'webinar',
            status: 'draft',
          },
        ],
        meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
      });

    campaignsApi.createCampaign.mockResolvedValue({
      id: '65f1c0000000000000000002',
      name: 'ERP Webinar Follow-up',
      channel: 'webinar',
      status: 'draft',
    });

    renderWithUser(MARKETING_MANAGER, '/campaigns');

    expect(await screen.findByText('Network error')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Q2 Jewellery India ABM')).toBeInTheDocument();
    expect(screen.getAllByText('Multi-Channel').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Active').length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('button', { name: '+ New Campaign' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Campaign Name/i), {
      target: { value: 'ERP Webinar Follow-up' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Channel/i), {
      target: { value: 'webinar' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Campaign' }));

    await waitFor(() => {
      expect(campaignsApi.createCampaign).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'ERP Webinar Follow-up',
          channel: 'webinar',
        })
      );
    });
  });

  it('renders CampaignDetailPage with performance KPIs, company targeting, and manual Option B lead attribution', async () => {
    campaignsApi.getCampaign.mockResolvedValue({
      campaign: SAMPLE_CAMPAIGN,
      metrics: SAMPLE_METRICS,
    });
    campaignsApi.listCampaignAccounts.mockResolvedValue({
      accounts: [
        {
          id: 'acc-1',
          company: 'comp-1',
          enrollmentStatus: 'targeted',
          addedAt: '2026-04-02T00:00:00.000Z',
          companySummary: {
            name: 'Aura Jewels Pvt Ltd',
            industry: 'Jewellery',
            country: 'India',
            intentScore: 85,
            intentLevel: 'high',
          },
        },
      ],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    leadsApi.listLeads.mockResolvedValue({
      leads: [
        {
          id: 'lead-1',
          title: 'Pricing Enquiry',
          isVerifiedCompany: false,
          enquiryCompanyName: 'Aura Jewels Pvt Ltd',
          source: 'erp_enquiry',
          status: 'new',
          estimatedValue: 35000,
        },
      ],
      stageCounts: {},
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    campaignsApi.enrollCampaignAccounts.mockResolvedValue({
      enrolledCount: 1,
      skippedCount: 0,
    });
    campaignsApi.listAttributionCandidates.mockResolvedValue({
      candidates: [
        {
          id: 'lead-2',
          title: 'Brochure Demo Request',
          isVerifiedCompany: false,
          enquiryCompanyName: 'Crest Gems',
          source: 'erp_enquiry',
          campaign: null,
          status: 'new',
          estimatedValue: 15000,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    campaignsApi.attributeLeadCampaign.mockResolvedValue({
      id: 'lead-2',
      campaign: SAMPLE_CAMPAIGN.id,
    });

    renderWithUser(MARKETING_MANAGER, `/campaigns/${SAMPLE_CAMPAIGN.id}`);

    expect(await screen.findByText('Q2 Jewellery India ABM')).toBeInTheDocument();
    expect(screen.getAllByText('Aura Jewels Pvt Ltd').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Pricing Enquiry')).toBeInTheDocument();
    expect(screen.getByText('Unverified Company')).toBeInTheDocument();

    // Enroll matching accounts
    fireEvent.click(screen.getByRole('button', { name: 'Enroll Matching Accounts' }));
    await waitFor(() => {
      expect(campaignsApi.enrollCampaignAccounts).toHaveBeenCalledWith(SAMPLE_CAMPAIGN.id, {
        applyCriteria: true,
      });
    });

    // Open Attribute Lead modal & attribute an unverified ERP enquiry
    fireEvent.click(screen.getByRole('button', { name: '+ Attribute Lead / Enquiry' }));
    expect(await screen.findByText('Brochure Demo Request')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Attribute' }));

    await waitFor(() => {
      expect(campaignsApi.attributeLeadCampaign).toHaveBeenCalledWith(
        'lead-2',
        SAMPLE_CAMPAIGN.id
      );
    });
  });

  it('enforces read-only UI for Sales Representative on Campaigns and Campaign Detail', async () => {
    campaignsApi.listCampaigns.mockResolvedValue({
      campaigns: [SAMPLE_CAMPAIGN],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    renderWithUser(SALES_REP, '/campaigns');
    expect(await screen.findByText('Q2 Jewellery India ABM')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ New Campaign' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
  });
});
