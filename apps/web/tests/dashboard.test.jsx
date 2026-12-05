import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import { DashboardPage } from '../src/features/dashboard/DashboardPage.jsx';
import { NotificationProvider } from '../src/features/notifications/NotificationContext.jsx';
import { apiClient } from '../src/services/apiClient.js';

function makeUser(role) {
  return {
    id: '65f0a1b2c3d4e5f6a7b8c9d0',
    name: `Test ${role}`,
    email: `${role}@marketpulse.local`,
    role,
    isActive: true,
  };
}

function mockDashboardApi({
  role = 'sales_manager',
  empty = false,
  failOverview = false,
  onCompleteTask,
} = {}) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
    if (path.startsWith('/notifications/unread-count')) {
      return { data: { unreadCount: 0 } };
    }

    if (path.startsWith('/analytics/overview')) {
      if (failOverview) {
        throw new Error('Analytics overview unavailable.');
      }
      return {
        data: {
          scope: { role },
          kpis: {
            highIntentCompanies: { value: empty ? 0 : 4 },
            totalLeads: { value: empty ? 0 : 12 },
            newLeads: { value: empty ? 0 : 3 },
            convertedLeads: { value: empty ? 0 : 2 },
            activeCampaigns: { value: empty ? 0 : 1 },
            totalCompanies: { value: empty ? 0 : 18 },
          },
        },
      };
    }

    if (path.startsWith('/analytics/leads')) {
      return {
        data: {
          byStatus: [
            { status: 'new', count: empty ? 0 : 4 },
            { status: 'contacted', count: empty ? 0 : 3 },
            { status: 'qualified', count: empty ? 0 : 2 },
            { status: 'proposal', count: empty ? 0 : 1 },
            { status: 'negotiation', count: 0 },
            { status: 'converted', count: empty ? 0 : 2 },
            { status: 'lost', count: 0 },
          ],
        },
      };
    }

    if (path.startsWith('/analytics/activities')) {
      return {
        data: {
          items: empty
            ? []
            : [
                {
                  id: 'act-1',
                  eventType: 'pricing_visit',
                  pointsAwarded: 20,
                  occurredAt: '2026-12-01T10:00:00.000Z',
                  company: {
                    id: '65f0a1b2c3d4e5f6a7b8c9d1',
                    name: 'Aura Jewels Pvt Ltd',
                    intentLevel: 'high',
                    intentScore: 85,
                  },
                },
              ],
        },
        meta: { page: 1, limit: 6, total: empty ? 0 : 1, totalPages: 1 },
      };
    }

    if (path.startsWith('/companies')) {
      return {
        data: {
          companies: empty
            ? []
            : [
                {
                  _id: '65f0a1b2c3d4e5f6a7b8c9d1',
                  name: 'Aura Jewels Pvt Ltd',
                  industry: 'Jewellery',
                  country: 'India',
                  intentScore: 85,
                  intentLevel: 'high',
                  lastActivityAt: '2026-12-01T10:00:00.000Z',
                },
              ],
        },
        meta: { page: 1, limit: 6, total: empty ? 0 : 1, totalPages: 1 },
      };
    }

    if (path.startsWith('/tasks')) {
      if (role === 'marketing_manager') {
        throw new Error('Forbidden');
      }
      if (path.includes('overdue=true')) {
        return {
          data: {
            tasks: empty
              ? []
              : [
                  {
                    _id: 'task-overdue-1',
                    title: 'Call Aura Jewels VP Ops',
                    priority: 'high',
                    status: 'pending',
                    isOverdue: true,
                    isDueSoon: false,
                    dueDate: '2026-11-30T10:00:00.000Z',
                    company: '65f0a1b2c3d4e5f6a7b8c9d1',
                    companySummary: {
                      _id: '65f0a1b2c3d4e5f6a7b8c9d1',
                      name: 'Aura Jewels Pvt Ltd',
                    },
                  },
                ],
          },
          meta: { page: 1, limit: 4, total: empty ? 0 : 1, totalPages: 1 },
        };
      }
      return {
        data: { tasks: [] },
        meta: { page: 1, limit: 4, total: 0, totalPages: 1 },
      };
    }

    if (path.startsWith('/campaigns')) {
      return {
        data: {
          campaigns: empty
            ? []
            : [
                {
                  _id: 'camp-1',
                  name: 'Q4 Jewellery ABM',
                  channel: 'multi_channel',
                  status: 'active',
                },
              ],
        },
        meta: { page: 1, limit: 5, total: empty ? 0 : 1, totalPages: 1 },
      };
    }

    return { data: {} };
  });
}

function renderDashboard(user) {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <AuthProvider initialUser={user}>
        <NotificationProvider socketFactory={() => null}>
          <DashboardPage />
        </NotificationProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('CRM Operational Dashboard (Part 17A)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['admin', 'sales_manager', 'sales_rep'])(
    'renders KPIs, High-Intent Accounts, Priority Tasks, Pipeline Snapshot, and Recent Signals for %s',
    async (role) => {
      const getSpy = mockDashboardApi({ role });
      const patchSpy = vi
        .spyOn(apiClient, 'patch')
        .mockResolvedValue({ data: { task: { _id: 'task-overdue-1', status: 'completed' } } });

      renderDashboard(makeUser(role));

      expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();

      await waitFor(() => {
        expect(screen.getByText('High-Intent Accounts')).toBeInTheDocument();
        expect(screen.getByText('Urgent Tasks')).toBeInTheDocument();
        expect(screen.getByText('Call Aura Jewels VP Ops')).toBeInTheDocument();
      });

      expect(screen.getAllByText('Aura Jewels Pvt Ltd').length).toBeGreaterThan(0);
      expect(screen.getByText('85/100')).toBeInTheDocument();
      expect(screen.getByText(/Pricing Visit/)).toBeInTheDocument();
      expect(screen.getByText('+20 pts')).toBeInTheDocument();

      // Quick-complete task button works
      fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
      await waitFor(() => {
        expect(patchSpy).toHaveBeenCalledWith('/tasks/task-overdue-1/complete', {});
        expect(screen.getByText('Task marked as completed.')).toBeInTheDocument();
      });

      // Timeframe switch triggers re-fetch
      fireEvent.change(screen.getByLabelText('Dashboard timeframe'), { target: { value: '7d' } });
      await waitFor(() => {
        expect(getSpy).toHaveBeenCalledWith(expect.stringContaining('/analytics/overview?range=7d'));
      });
    }
  );

  it('scopes Marketing Manager view without calling /tasks and displays Active ABM Campaigns', async () => {
    const getSpy = mockDashboardApi({ role: 'marketing_manager' });

    renderDashboard(makeUser('marketing_manager'));

    await waitFor(() => {
      expect(screen.getByText('Tracked Companies')).toBeInTheDocument();
      expect(screen.getByText('Active ABM Campaigns')).toBeInTheDocument();
      expect(screen.getByText('Q4 Jewellery ABM')).toBeInTheDocument();
    });

    expect(screen.queryByText('Urgent Tasks')).not.toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalledWith(expect.stringContaining('/tasks'));
  });

  it('renders empty states and error retry cleanly', async () => {
    mockDashboardApi({ role: 'sales_rep', empty: true, failOverview: true });

    renderDashboard(makeUser('sales_rep'));

    await waitFor(() => {
      expect(screen.getByText('Analytics overview unavailable.')).toBeInTheDocument();
      expect(screen.getByText(/No high-intent accounts yet\./)).toBeInTheDocument();
      expect(screen.getByText(/You're caught up/)).toBeInTheDocument();
      expect(screen.getByText(/No recent buyer signals recorded/)).toBeInTheDocument();
    });

    expect(screen.getAllByRole('button', { name: 'Retry' }).length).toBeGreaterThan(0);
  });
});
