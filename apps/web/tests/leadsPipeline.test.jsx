import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/App.jsx';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import * as companiesApi from '../src/features/companies/companiesApi.js';
import * as contactsApi from '../src/features/contacts/contactsApi.js';
import * as leadsApi from '../src/features/leads/leadsApi.js';
import { apiClient } from '../src/services/apiClient.js';

vi.mock('../src/features/companies/companiesApi.js', () => ({
  listCompanies: vi.fn(),
  getCompany: vi.fn(),
  createCompany: vi.fn(),
  updateCompany: vi.fn(),
  archiveCompany: vi.fn(),
}));

vi.mock('../src/features/contacts/contactsApi.js', () => ({
  listContacts: vi.fn(),
  createContact: vi.fn(),
  updateContact: vi.fn(),
  setPrimaryContact: vi.fn(),
  archiveContact: vi.fn(),
}));

vi.mock('../src/features/leads/leadsApi.js', () => ({
  listLeads: vi.fn(),
  getLead: vi.fn(),
  createLead: vi.fn(),
  updateLead: vi.fn(),
  transitionLeadStatus: vi.fn(),
  linkLeadCompany: vi.fn(),
  archiveLead: vi.fn(),
}));

const SALES_MANAGER = {
  id: '507f1f77bcf86cd799439011',
  name: 'Riya Manager',
  email: 'mgr@marketpulse.local',
  role: 'sales_manager',
  isActive: true,
};

const MARKETING_MANAGER = {
  id: '507f1f77bcf86cd799439012',
  name: 'Meera Marketing',
  email: 'mkt@marketpulse.local',
  role: 'marketing_manager',
  isActive: true,
};

const SAMPLE_LEADS = [
  {
    _id: '65f1a0000000000000000001',
    title: 'ERP Suite Rollout',
    company: '65f1b0000000000000000001',
    companySummary: { name: 'Aura Jewels Pvt Ltd' },
    isVerifiedCompany: true,
    status: 'qualified',
    estimatedValue: 45000,
    source: 'manual',
    campaign: null,
    campaignSummary: null,
    assignedTo: SALES_MANAGER.id,
    assignedToUser: { name: 'Riya Manager' },
    notes: 'High priority account.',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    isArchived: false,
  },
  {
    _id: '65f1a0000000000000000002',
    title: 'Warehouse Demo Req',
    company: null,
    isVerifiedCompany: false,
    enquiryCompanyName: 'Apex Gems Co.',
    status: 'new',
    estimatedValue: 0,
    source: 'erp_enquiry',
    campaign: null,
    campaignSummary: null,
    assignedTo: SALES_MANAGER.id,
    assignedToUser: { name: 'Riya Manager' },
    notes: '',
    createdAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
    isArchived: false,
  },
];

const SAMPLE_STAGE_COUNTS = {
  new: 1,
  contacted: 0,
  qualified: 1,
  proposal: 0,
  negotiation: 0,
  converted: 0,
  lost: 0,
};

function renderWithAuth(initialEntry, user = SALES_MANAGER) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider client={apiClient} initialUser={user}>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('CRM Leads Pipeline UI (RTL)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders loading, list data, unverified enquiry badge, Board view, and stage summary', async () => {
    leadsApi.listLeads.mockResolvedValue({
      leads: SAMPLE_LEADS,
      stageCounts: SAMPLE_STAGE_COUNTS,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });

    renderWithAuth('/leads', SALES_MANAGER);

    expect(screen.getByText(/Loading leads pipeline/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('ERP Suite Rollout')).toBeInTheDocument();
    });

    expect(screen.getByText('Aura Jewels Pvt Ltd')).toBeInTheDocument();
    expect(screen.getByText('Unverified Enquiry')).toBeInTheDocument();
    expect(screen.getByText('Apex Gems Co.')).toBeInTheDocument();
    expect(screen.getByText('All: 2')).toBeInTheDocument();
    expect(screen.getByText('Qualified: 1')).toBeInTheDocument();

    // Switch to Board view
    fireEvent.click(screen.getByRole('button', { name: 'Board' }));
    expect(screen.getByText('ERP Suite Rollout')).toBeInTheDocument();
    expect(screen.getByText('Warehouse Demo Req')).toBeInTheDocument();
  });

  it('handles empty state and API error state with retry', async () => {
    leadsApi.listLeads.mockRejectedValueOnce(new Error('Network timeout'));

    renderWithAuth('/leads', SALES_MANAGER);

    await waitFor(() => {
      expect(screen.getByText('Failed to load leads')).toBeInTheDocument();
    });
    expect(screen.getByText('Network timeout')).toBeInTheDocument();

    leadsApi.listLeads.mockResolvedValueOnce({
      leads: [],
      stageCounts: { new: 0, contacted: 0, qualified: 0, proposal: 0, negotiation: 0, converted: 0, lost: 0 },
      meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('No leads found')).toBeInTheDocument();
    });
  });

  it('applies search and filter controls', async () => {
    leadsApi.listLeads.mockResolvedValue({
      leads: SAMPLE_LEADS,
      stageCounts: SAMPLE_STAGE_COUNTS,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });

    renderWithAuth('/leads', SALES_MANAGER);
    await waitFor(() => expect(screen.getByText('ERP Suite Rollout')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('checkbox', { name: /Unverified Only/i }));

    await waitFor(() => {
      expect(leadsApi.listLeads).toHaveBeenLastCalledWith(
        expect.objectContaining({ unverifiedOnly: 'true', page: 1 })
      );
    });

    fireEvent.change(screen.getByLabelText('Filter by source'), {
      target: { value: 'erp_enquiry' },
    });

    await waitFor(() => {
      expect(leadsApi.listLeads).toHaveBeenLastCalledWith(
        expect.objectContaining({ source: 'erp_enquiry', unverifiedOnly: 'true' })
      );
    });
  });

  it('supports Create Lead modal with searchable Company & Contact selectors, clears incompatible Contact, and stage transition', async () => {
    leadsApi.listLeads.mockResolvedValue({
      leads: SAMPLE_LEADS,
      stageCounts: SAMPLE_STAGE_COUNTS,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });
    companiesApi.listCompanies.mockResolvedValue({
      companies: [
        { _id: '65f1b0000000000000000001', name: 'Aura Jewels Pvt Ltd', domain: 'aurajewels.com' },
        { _id: '65f1b0000000000000000002', name: 'Kiran Diamonds', domain: 'kirandiamonds.com' },
      ],
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });
    contactsApi.listContacts.mockResolvedValue({
      contacts: [
        {
          _id: '65f1c0000000000000000001',
          company: '65f1b0000000000000000001',
          firstName: 'Priya',
          lastName: 'Shah',
          email: 'priya@aurajewels.com',
          isPrimary: true,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    leadsApi.createLead.mockResolvedValue({
      _id: '65f1a0000000000000000003',
      title: 'New Jewellery Deal',
      status: 'new',
    });
    leadsApi.transitionLeadStatus.mockResolvedValue({
      ...SAMPLE_LEADS[0],
      status: 'lost',
      lostReason: 'Budget frozen',
    });

    renderWithAuth('/leads', SALES_MANAGER);
    await waitFor(() => expect(screen.getByText('ERP Suite Rollout')).toBeInTheDocument());

    // Open Create Lead modal
    fireEvent.click(screen.getByRole('button', { name: '+ New Lead' }));
    const createDialog = screen.getByRole('dialog');
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Create Lead' }));
    expect(within(createDialog).getByText('Lead title is required.')).toBeInTheDocument();

    fireEvent.change(within(createDialog).getByLabelText(/Lead Title/i), {
      target: { value: 'New Jewellery Deal' },
    });

    // Select Company A via searchable selector
    const companyCombo = within(createDialog).getByLabelText(/Company/i);
    fireEvent.focus(companyCombo);
    await waitFor(() => {
      expect(within(createDialog).getByRole('option', { name: /Aura Jewels Pvt Ltd/i })).toBeInTheDocument();
    });
    fireEvent.click(within(createDialog).getByRole('option', { name: /Aura Jewels Pvt Ltd/i }));

    // Select Contact filtered by Company A
    const contactCombo = within(createDialog).getByLabelText(/Contact/i);
    fireEvent.focus(contactCombo);
    await waitFor(() => {
      expect(contactsApi.listContacts).toHaveBeenCalledWith(
        expect.objectContaining({ company: '65f1b0000000000000000001' })
      );
      expect(within(createDialog).getByRole('option', { name: /Priya Shah/i })).toBeInTheDocument();
    });
    fireEvent.click(within(createDialog).getByRole('option', { name: /Priya Shah/i }));

    // Changing company clears incompatible Contact
    fireEvent.click(within(createDialog).getByRole('button', { name: /Clear Company/i }));
    const companyCombo2 = within(createDialog).getByLabelText(/Company/i);
    fireEvent.focus(companyCombo2);
    await waitFor(() => {
      expect(within(createDialog).getByRole('option', { name: /Kiran Diamonds/i })).toBeInTheDocument();
    });
    fireEvent.click(within(createDialog).getByRole('option', { name: /Kiran Diamonds/i }));

    fireEvent.click(within(createDialog).getByRole('button', { name: 'Create Lead' }));

    await waitFor(() => {
      expect(leadsApi.createLead).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'New Jewellery Deal',
          company: '65f1b0000000000000000002',
          source: 'manual',
        })
      );
      expect(leadsApi.createLead.mock.calls[0][0].contact).toBeUndefined();
    });
    expect(screen.getByText(/Lead "New Jewellery Deal" created./i)).toBeInTheDocument();

    // Advance Stage -> select 'lost' -> verify lostReason required
    const advanceButtons = screen.getAllByRole('button', { name: 'Advance Stage' });
    fireEvent.click(advanceButtons[0]);

    fireEvent.change(screen.getByLabelText('Next Stage'), { target: { value: 'lost' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Transition' }));
    expect(
      screen.getByText('Lost reason is required when marking a lead as lost.')
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Lost Reason/i), {
      target: { value: 'Budget frozen' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Transition' }));

    await waitFor(() => {
      expect(leadsApi.transitionLeadStatus).toHaveBeenCalledWith(
        '65f1a0000000000000000001',
        { status: 'lost', lostReason: 'Budget frozen' }
      );
    });
  });

  it('supports Link/Verify Company flow on unverified Lead Detail', async () => {
    leadsApi.getLead.mockResolvedValue(SAMPLE_LEADS[1]);
    companiesApi.listCompanies.mockResolvedValue({
      companies: [
        { _id: '65f1b0000000000000000001', name: 'Aura Jewels Pvt Ltd', domain: 'aurajewels.com' },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    leadsApi.linkLeadCompany.mockResolvedValue({
      ...SAMPLE_LEADS[1],
      company: '65f1b0000000000000000001',
      companySummary: { name: 'Aura Jewels Pvt Ltd' },
      isVerifiedCompany: true,
    });

    renderWithAuth(`/leads/${SAMPLE_LEADS[1]._id}`, SALES_MANAGER);
    await waitFor(() => expect(screen.getByText('Warehouse Demo Req')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Link \/ Verify Company/i }));
    const linkDialog = screen.getByRole('dialog');

    const companyCombo = within(linkDialog).getByLabelText(/Verified Company/i);
    fireEvent.focus(companyCombo);
    await waitFor(() => {
      expect(within(linkDialog).getByRole('option', { name: /Aura Jewels Pvt Ltd/i })).toBeInTheDocument();
    });
    fireEvent.click(within(linkDialog).getByRole('option', { name: /Aura Jewels Pvt Ltd/i }));
    fireEvent.click(within(linkDialog).getByRole('button', { name: 'Link & Verify' }));

    await waitFor(() => {
      expect(leadsApi.linkLeadCompany).toHaveBeenCalledWith(
        SAMPLE_LEADS[1]._id,
        expect.objectContaining({
          company: '65f1b0000000000000000001',
          contact: null,
        })
      );
    });
    expect(screen.getByText('Company linked and verified.')).toBeInTheDocument();
  });

  it('enforces role-aware UI for Marketing Manager and renders /leads/:id detail view', async () => {
    leadsApi.listLeads.mockResolvedValue({
      leads: SAMPLE_LEADS,
      stageCounts: SAMPLE_STAGE_COUNTS,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });

    const { unmount } = renderWithAuth('/leads', MARKETING_MANAGER);
    await waitFor(() => expect(screen.getByText('ERP Suite Rollout')).toBeInTheDocument());

    // Marketing Manager cannot mutate stages or filter by assignee
    expect(screen.queryByRole('button', { name: 'Advance Stage' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filter by assigned user ID')).not.toBeInTheDocument();
    unmount();

    // Lead Detail Page as Sales Manager
    leadsApi.getLead.mockResolvedValue(SAMPLE_LEADS[0]);
    leadsApi.updateLead.mockResolvedValue({
      ...SAMPLE_LEADS[0],
      title: 'Updated ERP Rollout',
      estimatedValue: 55000,
    });

    renderWithAuth(`/leads/${SAMPLE_LEADS[0]._id}`, SALES_MANAGER);
    await waitFor(() => expect(screen.getByText('Lead Details')).toBeInTheDocument());

    expect(screen.getByRole('button', { name: 'Advance Stage' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive Lead' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Updated ERP Rollout' },
    });
    fireEvent.change(screen.getByLabelText('Estimated Value (USD)'), {
      target: { value: '55000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => {
      expect(leadsApi.updateLead).toHaveBeenCalledWith(
        SAMPLE_LEADS[0]._id,
        expect.objectContaining({
          title: 'Updated ERP Rollout',
          estimatedValue: 55000,
        })
      );
    });
    expect(screen.getByText('Lead details updated.')).toBeInTheDocument();
  });
});
