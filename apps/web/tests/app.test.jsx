import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/app/App.jsx';
import { ErrorBoundary } from '../src/components/ErrorBoundary.jsx';
import { AuthProvider } from '../src/features/auth/AuthContext.jsx';
import { apiClient } from '../src/services/apiClient.js';

const MOCK_AUTH_USER = {
  id: '65f0a1b2c3d4e5f6a7b8c9d0',
  name: 'Aarav Mehta',
  email: 'aarav@marketpulse.local',
  role: 'sales_rep',
  isActive: true,
};

describe('MarketPulse CRM app foundation', () => {
  it('renders the application shell and real dashboard on /dashboard when authenticated', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: {} });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider initialUser={MOCK_AUTH_USER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('MarketPulse')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    });
    expect(screen.getByRole('navigation', { name: 'Primary CRM Navigation' })).toBeInTheDocument();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('renders the 404 NotFoundPage for unknown authenticated routes', () => {
    render(
      <MemoryRouter initialEntries={['/nonexistent-route']}>
        <AuthProvider initialUser={MOCK_AUTH_USER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return to Dashboard' })).toHaveAttribute(
      'href',
      '/dashboard'
    );
  });

  it('catches render errors in ErrorBoundary', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function BrokenComponent() {
      throw new Error('Test render failure');
    }

    render(
      <ErrorBoundary>
        <BrokenComponent />
      </ErrorBoundary>
    );

    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalled();
  });
});
