import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/App.jsx';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import * as companiesApi from '../src/features/companies/companiesApi.js';
import { NotificationProvider } from '../src/features/notifications/NotificationContext.jsx';
import * as notificationsApi from '../src/features/notifications/notificationsApi.js';
import * as tasksApi from '../src/features/tasks/tasksApi.js';

vi.mock('../src/features/companies/companiesApi.js', () => ({
  listCompanies: vi.fn(),
}));

vi.mock('../src/features/tasks/tasksApi.js', () => ({
  listTasks: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  completeTask: vi.fn(),
  deleteTask: vi.fn(),
}));

vi.mock('../src/features/notifications/notificationsApi.js', () => ({
  listNotifications: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  markNotificationAsRead: vi.fn(),
  markAllNotificationsAsRead: vi.fn(),
}));

function createMockSocket() {
  const listeners = new Map();
  return {
    on: vi.fn((event, handler) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
    }),
    off: vi.fn((event, handler) => {
      listeners.get(event)?.delete(handler);
    }),
    removeAllListeners: vi.fn(() => listeners.clear()),
    disconnect: vi.fn(),
    emitServerEvent(event, payload) {
      for (const handler of listeners.get(event) || []) {
        handler(payload);
      }
    },
    listenerCount(event) {
      return listeners.get(event)?.size || 0;
    },
  };
}

const SALES_MANAGER = {
  id: '507f1f77bcf86cd799439011',
  name: 'Riya Manager',
  email: 'mgr@marketpulse.local',
  role: 'sales_manager',
  isActive: true,
};

const SALES_REP = {
  id: '507f1f77bcf86cd799439012',
  name: 'Arjun Rep',
  email: 'rep@marketpulse.local',
  role: 'sales_rep',
  isActive: true,
};

const MARKETING_MANAGER = {
  id: '507f1f77bcf86cd799439013',
  name: 'Meera Marketing',
  email: 'mkt@marketpulse.local',
  role: 'marketing_manager',
  isActive: true,
};

describe('Tasks & Notifications CRM UI (Part 13)', () => {
  let mockSocket;
  let socketFactory;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSocket = createMockSocket();
    socketFactory = vi.fn(() => mockSocket);

    companiesApi.listCompanies.mockResolvedValue({
      companies: [{ _id: '65f1b0000000000000000001', name: 'Aura Jewels Pvt Ltd' }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    tasksApi.listTasks.mockResolvedValue({
      tasks: [
        {
          _id: '65f1c0000000000000000001',
          title: 'Follow up with Aura Jewels',
          description: 'Review pricing tier',
          company: '65f1b0000000000000000001',
          companySummary: { _id: '65f1b0000000000000000001', name: 'Aura Jewels Pvt Ltd' },
          lead: null,
          priority: 'high',
          status: 'pending',
          dueDate: new Date(Date.now() - 3600_000).toISOString(),
          isOverdue: true,
          isDueSoon: false,
          createdBy: SALES_MANAGER.id,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    tasksApi.completeTask.mockResolvedValue({
      _id: '65f1c0000000000000000001',
      status: 'completed',
      isOverdue: false,
    });

    notificationsApi.getUnreadNotificationCount.mockResolvedValue(2);
    notificationsApi.listNotifications.mockResolvedValue({
      notifications: [
        {
          _id: '65f1d0000000000000000001',
          type: 'task_due_soon',
          title: 'Task due soon: Follow up with Aura Jewels',
          message: 'Due within 24 hours',
          entityType: 'task',
          entityId: '65f1c0000000000000000001',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1, unreadCount: 2 },
    });
    notificationsApi.markNotificationAsRead.mockResolvedValue({
      _id: '65f1d0000000000000000001',
      isRead: true,
    });
  });

  function renderAtRoute(route, user = SALES_MANAGER) {
    return render(
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider initialUser={user}>
          <NotificationProvider socketFactory={socketFactory}>
            <AppRoutes />
          </NotificationProvider>
        </AuthProvider>
      </MemoryRouter>
    );
  }

  it('renders Tasks work queue, filters, role-aware controls, and completes a task', async () => {
    renderAtRoute('/tasks', SALES_REP);

    await screen.findByText('Follow up with Aura Jewels');
    expect(screen.getAllByText('Overdue').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByPlaceholderText(/Filter by Assigned User ID/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
    await waitFor(() => {
      expect(tasksApi.completeTask).toHaveBeenCalledWith('65f1c0000000000000000001');
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Due Soon' }));
    await waitFor(() => {
      expect(tasksApi.listTasks).toHaveBeenCalledWith(
        expect.objectContaining({ dueSoon: true })
      );
    });
  });

  it('renders Notifications page, header unread badge, Socket.IO live updates, reconnect recovery, and cleanup', async () => {
    const { unmount } = renderAtRoute('/notifications', SALES_MANAGER);

    await screen.findByText('Task due soon: Follow up with Aura Jewels');
    expect(screen.getByTestId('header-unread-badge')).toHaveTextContent('2');

    // Simulate incoming Socket.IO notification:new + unread count
    mockSocket.emitServerEvent('notification:new', {
      id: '65f1d0000000000000000099',
      type: 'lead_assigned',
      title: 'New lead assigned',
      message: 'Enterprise deal',
      entityType: 'lead',
      entityId: '65f1a0000000000000000001',
      createdAt: new Date().toISOString(),
    });
    mockSocket.emitServerEvent('notification:unread_count', { count: 3 });

    await waitFor(() => {
      expect(screen.getByTestId('header-unread-badge')).toHaveTextContent('3');
    });

    // Simulate reconnect -> re-fetches unread count and persistent notification list
    const beforeCountCalls = notificationsApi.getUnreadNotificationCount.mock.calls.length;
    const beforeListCalls = notificationsApi.listNotifications.mock.calls.length;
    mockSocket.emitServerEvent('connect');
    await waitFor(() => {
      expect(notificationsApi.getUnreadNotificationCount.mock.calls.length).toBeGreaterThan(
        beforeCountCalls
      );
      expect(notificationsApi.listNotifications.mock.calls.length).toBeGreaterThan(
        beforeListCalls
      );
    });

    // Mark notification as read
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }));
    await waitFor(() => {
      expect(notificationsApi.markNotificationAsRead).toHaveBeenCalledWith(
        '65f1d0000000000000000001'
      );
    });

    // Unmount cleans up socket listeners and disconnects
    unmount();
    expect(mockSocket.disconnect).toHaveBeenCalled();
    expect(mockSocket.listenerCount('notification:new')).toBe(0);
  });

  it('hides Tasks navigation and blocks direct /tasks view for Marketing Manager', async () => {
    renderAtRoute('/tasks', MARKETING_MANAGER);

    await screen.findByText('Access Restricted');
    expect(tasksApi.listTasks).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Tasks' })).not.toBeInTheDocument();
  });
});
