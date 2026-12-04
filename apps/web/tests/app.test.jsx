import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/app/App.jsx';
import { ErrorBoundary } from '../src/components/ErrorBoundary.jsx';

describe('MarketPulse CRM app foundation', () => {
  it('renders the application shell and workspace foundation on /dashboard', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByText('MarketPulse')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Workspace Foundation' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Primary CRM Navigation' })).toBeInTheDocument();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('renders the 404 NotFoundPage for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/nonexistent-route']}>
        <AppRoutes />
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
