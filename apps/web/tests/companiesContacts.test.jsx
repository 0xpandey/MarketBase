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
  listCompanyActivities: vi.fn(),
  recalculateCompanyIntent: vi.fn(),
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

const SALES_REP = {
  id: '507f1f77bcf86cd799439013',
  name: 'Amit Rep',
  email: 'rep@marketpulse.local',
  role: 'sales_rep',
  isActive: true,
};

const MARKETING_MANAGER = {
  id: '507f1f77bcf86cd799439012',
  name: 'Meera Marketing',
  email: 'mkt@marketpulse.local',
  role: 'marketing_manager',
  isActive: true,
};

const SAMPLE_COMPANIES = [
  {
    _id: '65f1b0000000000000000001',
    name: 'Aura Jewels Pvt Ltd',
    domain: 'aurajewels.com',
    industry: 'Jewellery',
    country: 'India',
    companySize: 'medium',
    status: 'prospect',
    intentScore: 85,
    intentLevel: 'high',
    owner: SALES_MANAGER.id,
    ownerUser: { name: 'Riya Manager' },
    isArchived: false,
  },
];

const SAMPLE_CONTACTS = [
  {
    _id: '65f1c0000000000000000001',
    company: '65f1b0000000000000000001',
    companySummary: { name: 'Aura Jewels Pvt Ltd' },
    firstName: 'Priya',
    lastName: 'Shah',
    email: 'priya@aurajewels.com',
    phone: '+91-9876543210',
    jobTitle: 'VP Operations',
    department: 'Operations',
    isPrimary: false,
    owner: SALES_MANAGER.id,
    ownerUser: { name: 'Riya Manager' },
    isArchived: false,
  },
];

function renderWithAuth(initialEntry, user = SALES_MANAGER) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider client={apiClient} initialUser={user}>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Companies & Contacts UI (RTL)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    companiesApi.listCompanyActivities.mockResolvedValue({
      activities: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
  });

  it('renders Companies list states, Create Company modal, Archive confirmation, and error retry', async () => {
    companiesApi.listCompanies
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockResolvedValue({
        companies: SAMPLE_COMPANIES,
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

    companiesApi.createCompany.mockResolvedValue({
      ...SAMPLE_COMPANIES[0],
      _id: '65f1b0000000000000000002',
      name: 'Kiran Diamonds',
    });

    companiesApi.archiveCompany.mockResolvedValue({
      ...SAMPLE_COMPANIES[0],
      isArchived: true,
    });

    renderWithAuth('/companies', SALES_MANAGER);

    // Error + Retry state
    await waitFor(() => {
      expect(screen.getByText('Network timeout')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    // Success state
    await waitFor(() => {
      expect(screen.getByText('Aura Jewels Pvt Ltd')).toBeInTheDocument();
    });
    expect(screen.getByText('85/100')).toBeInTheDocument();

    // Create Company
    fireEvent.click(screen.getByRole('button', { name: '+ New Company' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Company Name/i), {
      target: { value: 'Kiran Diamonds' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Industry/i), {
      target: { value: 'Jewellery' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Country/i), {
      target: { value: 'India' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Company' }));

    await waitFor(() => {
      expect(companiesApi.createCompany).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Kiran Diamonds',
          industry: 'Jewellery',
          country: 'India',
        })
      );
    });

    // Archive confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    const confirmDialog = screen.getByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Archive Company' }));

    await waitFor(() => {
      expect(companiesApi.archiveCompany).toHaveBeenCalledWith('65f1b0000000000000000001');
    });
  });

  it('enforces role-aware actions on Companies and Contacts for Marketing Manager and Sales Rep', async () => {
    companiesApi.listCompanies.mockResolvedValue({
      companies: SAMPLE_COMPANIES,
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    // Marketing Manager: read-only on Companies
    const { unmount } = renderWithAuth('/companies', MARKETING_MANAGER);
    await waitFor(() => {
      expect(screen.getByText('Aura Jewels Pvt Ltd')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: '+ New Company' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    unmount();

    // Sales Rep: can create/edit, cannot archive
    renderWithAuth('/companies', SALES_REP);
    await waitFor(() => {
      expect(screen.getByText('Aura Jewels Pvt Ltd')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: '+ New Company' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
  });

  it('renders Company Detail workspace with firmographics, stored intent, Contacts, and Leads', async () => {
    companiesApi.getCompany.mockResolvedValue(SAMPLE_COMPANIES[0]);
    contactsApi.listContacts.mockResolvedValue({
      contacts: SAMPLE_CONTACTS,
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    leadsApi.listLeads.mockResolvedValue({
      leads: [
        {
          _id: '65f1a0000000000000000001',
          title: 'ERP Suite Rollout',
          status: 'qualified',
          estimatedValue: 45000,
          assignedTo: SALES_MANAGER.id,
          assignedToUser: { name: 'Riya Manager' },
        },
      ],
      stageCounts: {},
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    contactsApi.setPrimaryContact.mockResolvedValue({
      ...SAMPLE_CONTACTS[0],
      isPrimary: true,
    });

    renderWithAuth('/companies/65f1b0000000000000000001', SALES_MANAGER);

    await waitFor(() => {
      expect(screen.getByText('Aura Jewels Pvt Ltd')).toBeInTheDocument();
    });

    expect(screen.getByText('85 / 100')).toBeInTheDocument();
    expect(screen.getByText('Priya Shah')).toBeInTheDocument();
    expect(screen.getByText('ERP Suite Rollout')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reassign Owner' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive Company' })).toBeInTheDocument();

    // Set Primary from Company Detail
    fireEvent.click(screen.getByRole('button', { name: 'Set Primary' }));
    await waitFor(() => {
      expect(contactsApi.setPrimaryContact).toHaveBeenCalledWith('65f1c0000000000000000001');
    });
  });

  it('renders Contacts page with Set Primary, Create Contact, and Archive', async () => {
    contactsApi.listContacts.mockResolvedValue({
      contacts: SAMPLE_CONTACTS,
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    companiesApi.listCompanies.mockResolvedValue({
      companies: SAMPLE_COMPANIES,
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    contactsApi.createContact.mockResolvedValue({
      ...SAMPLE_CONTACTS[0],
      _id: '65f1c0000000000000000002',
      firstName: 'Ananya',
      lastName: 'Verma',
      email: 'ananya@aurajewels.com',
    });

    renderWithAuth('/contacts', SALES_MANAGER);

    await waitFor(() => {
      expect(screen.getByText('Priya Shah')).toBeInTheDocument();
    });

    // Open New Contact modal and select company via searchable CompanySelector
    fireEvent.click(screen.getByRole('button', { name: '+ New Contact' }));
    const dialog = screen.getByRole('dialog');

    const companyCombobox = within(dialog).getByRole('combobox', { name: /Company/i });
    fireEvent.focus(companyCombobox);

    await waitFor(() => {
      expect(within(dialog).getByRole('option', { name: /Aura Jewels Pvt Ltd/i })).toBeInTheDocument();
    });
    fireEvent.click(within(dialog).getByRole('option', { name: /Aura Jewels Pvt Ltd/i }));

    fireEvent.change(within(dialog).getByLabelText(/First Name/i), {
      target: { value: 'Ananya' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Last Name/i), {
      target: { value: 'Verma' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Email/i), {
      target: { value: 'ananya@aurajewels.com' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Contact' }));

    await waitFor(() => {
      expect(contactsApi.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          company: '65f1b0000000000000000001',
          firstName: 'Ananya',
          lastName: 'Verma',
          email: 'ananya@aurajewels.com',
        })
      );
    });
  });

  it('renders Company Activity Timeline states, filter, and role-scoped Intent Recalculate', async () => {
    companiesApi.getCompany.mockResolvedValue(SAMPLE_COMPANIES[0]);
    contactsApi.listContacts.mockResolvedValue({
      contacts: [],
      meta: { page: 1, limit: 50, total: 0, totalPages: 1 },
    });
    leadsApi.listLeads.mockResolvedValue({
      leads: [],
      meta: { page: 1, limit: 50, total: 0, totalPages: 1 },
    });
    companiesApi.listCompanyActivities
      .mockRejectedValueOnce(new Error('Timeline unavailable'))
      .mockResolvedValueOnce({
        activities: [
          {
            _id: '65f1d0000000000000000001',
            eventType: 'pricing_visit',
            pointsAwarded: 20,
            metadata: { pageTitle: 'NexusERP — Pricing' },
            occurredAt: '2026-12-04T10:00:00.000Z',
          },
          {
            _id: '65f1d0000000000000000002',
            eventType: 'brochure_download',
            pointsAwarded: 15,
            metadata: { brochureName: 'NexusERP_2026_Overview.pdf', brochureVersion: '2026.1' },
            occurredAt: '2026-12-04T09:50:00.000Z',
          },
        ],
        meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        activities: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
      });
    companiesApi.recalculateCompanyIntent.mockResolvedValue({
      intentScore: 35,
      intentLevel: 'low',
      lastActivityAt: '2026-12-04T10:00:00.000Z',
    });

    const { unmount } = renderWithAuth('/companies/65f1b0000000000000000001', SALES_MANAGER);

    expect(await screen.findByText('Timeline unavailable')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('+20 pts')).toBeInTheDocument();
    expect(screen.getByText('NexusERP_2026_Overview.pdf · v2026.1')).toBeInTheDocument();

    // Filter by eventType -> empty state for filter
    fireEvent.change(screen.getByLabelText('Filter activities by event type'), {
      target: { value: 'contact_submission' },
    });
    expect(
      await screen.findByText('No activities match the selected event type.')
    ).toBeInTheDocument();

    // Recalculate Intent button works for Sales Manager
    fireEvent.click(screen.getByRole('button', { name: 'Recalculate' }));
    await waitFor(() => {
      expect(companiesApi.recalculateCompanyIntent).toHaveBeenCalledWith(
        '65f1b0000000000000000001'
      );
    });
    expect(await screen.findByText('35 / 100')).toBeInTheDocument();

    unmount();

    // Sales Rep should not see Recalculate button
    companiesApi.listCompanyActivities.mockResolvedValue({
      activities: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    renderWithAuth('/companies/65f1b0000000000000000001', SALES_REP);
    await screen.findByText('Aura Jewels Pvt Ltd');
    expect(screen.queryByRole('button', { name: 'Recalculate' })).not.toBeInTheDocument();
  });
});
