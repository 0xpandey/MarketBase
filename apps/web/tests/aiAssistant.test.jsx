import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/App.jsx';
import * as aiApi from '../src/features/ai/aiApi.js';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import { NotificationProvider } from '../src/features/notifications/NotificationContext.jsx';
import * as notificationsApi from '../src/features/notifications/notificationsApi.js';
import { ApiClientError } from '../src/services/apiClient.js';

vi.mock('../src/features/ai/aiApi.js', () => ({
  queryAiAssistant: vi.fn(),
}));

vi.mock('../src/features/notifications/notificationsApi.js', () => ({
  listNotifications: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  markNotificationAsRead: vi.fn(),
  markAllNotificationsAsRead: vi.fn(),
}));

const SALES_REP = {
  id: '507f1f77bcf86cd799439011',
  name: 'Aarav Rep',
  email: 'rep@marketpulse.local',
  role: 'sales_rep',
  isActive: true,
};

const MARKETING_MANAGER = {
  id: '507f1f77bcf86cd799439012',
  name: 'Meera Marketing',
  email: 'mktg@marketpulse.local',
  role: 'marketing_manager',
  isActive: true,
};

function renderWithApp(user = SALES_REP) {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <AuthProvider initialUser={user}>
        <NotificationProvider>
          <AppRoutes />
        </NotificationProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('CRM AI Assistant Drawer UI (RTL)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notificationsApi.getUnreadNotificationCount.mockResolvedValue({ count: 0 });
  });

  it('opens drawer, submits query, shows loading, fallback indicator, citations, and safe plain text', async () => {
    let resolveQuery;
    aiApi.queryAiAssistant.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveQuery = resolve;
        })
    );

    renderWithApp(SALES_REP);

    fireEvent.click(screen.getByRole('button', { name: /AI Assistant/i }));
    const dialog = screen.getByRole('dialog', { name: /AI Account Intelligence/i });
    expect(dialog).toBeInTheDocument();

    // Suggested task question is visible for Sales Rep
    expect(screen.getByText(/Which tasks are overdue or due within the next 7 days/i)).toBeInTheDocument();

    const input = screen.getByLabelText(/Ask about accounts, intent, leads, or tasks/i);
    fireEvent.change(input, {
      target: { value: 'Which jewellery companies should the sales team contact today?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Ask Assistant/i }));

    expect(screen.getByRole('status', { name: /Analyzing authorized CRM records/i })).toBeInTheDocument();

    resolveQuery({
      answer: 'Contact Aurelia Jewels.<script>alert(1)</script>',
      provider: 'fallback',
      model: 'deterministic-local',
      usedFallback: true,
      fallbackReason: 'configured_fallback',
      citations: [
        {
          type: 'company',
          id: '507f1f77bcf86cd799439099',
          label: 'Aurelia Jewels',
          sublabel: 'Jewellery · Intent 85/100 (high)',
          link: '/companies/507f1f77bcf86cd799439099',
        },
      ],
      disclaimer: 'Read-only analysis grounded in authorized MarketPulse records. No CRM records were modified.',
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-fallback-indicator')).toBeInTheDocument();
    });

    const answerEl = screen.getByTestId('ai-answer-text');
    expect(answerEl.textContent).toContain('Contact Aurelia Jewels.');
    // Ensure no <script> element was injected into the DOM
    expect(dialog.querySelector('script')).toBeNull();

    expect(screen.getByText('Aurelia Jewels')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View' })).toHaveAttribute(
      'href',
      '/companies/507f1f77bcf86cd799439099'
    );
  });

  it('shows provider-unavailable state on 503 AI_UNAVAILABLE and hides task suggestion for Marketing Manager', async () => {
    aiApi.queryAiAssistant.mockRejectedValue(
      new ApiClientError({
        status: 503,
        code: 'AI_UNAVAILABLE',
        message: 'AI Assistant is currently disabled (AI_PROVIDER=none).',
      })
    );

    renderWithApp(MARKETING_MANAGER);

    fireEvent.click(screen.getByRole('button', { name: /AI Assistant/i }));
    expect(screen.queryByText(/Which tasks are overdue/i)).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: /Which jewellery companies should the sales team contact today, and why\?/i,
      })
    );

    await waitFor(() => {
      expect(screen.getByText('AI Unavailable')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/AI Assistant is currently disabled \(AI_PROVIDER=none\)/i)
    ).toBeInTheDocument();
  });

  it('validates empty input and handles error + Escape close', async () => {
    aiApi.queryAiAssistant.mockRejectedValueOnce(
      new ApiClientError({
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Too many AI queries.',
      })
    );

    renderWithApp(SALES_REP);
    fireEvent.click(screen.getByRole('button', { name: /AI Assistant/i }));

    // Empty submit shows inline validation error
    fireEvent.click(screen.getByRole('button', { name: /Ask Assistant/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Please enter a question/i);
    expect(aiApi.queryAiAssistant).not.toHaveBeenCalled();

    // Server error shows alert
    const input = screen.getByLabelText(/Ask about accounts, intent, leads, or tasks/i);
    fireEvent.change(input, { target: { value: 'Summarize accounts' } });
    fireEvent.click(screen.getByRole('button', { name: /Ask Assistant/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Too many AI queries/i);
    });

    // Escape key closes drawer
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('displays Gemini provider badge when provider=gemini', async () => {
    aiApi.queryAiAssistant.mockResolvedValue({
      answer: 'Contact Aurelia Jewels Pvt Ltd today.',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      usedFallback: false,
      citations: [],
    });

    renderWithApp(SALES_REP);
    fireEvent.click(screen.getByRole('button', { name: /AI Assistant/i }));
    fireEvent.click(
      screen.getByRole('button', {
        name: /Which jewellery companies should the sales team contact today, and why\?/i,
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Gemini (gemini-3.5-flash-lite)')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('ai-fallback-indicator')).not.toBeInTheDocument();
  });
});
