import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ErpRoutes } from '../src/App.jsx';

describe('NexusERP demo app foundation', () => {
  it('renders the Home landing page with navigation without console errors', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/']}>
        <ErpRoutes />
      </MemoryRouter>
    );

    expect(screen.getAllByText('NexusERP')).toHaveLength(2);
    expect(
      screen.getByRole('heading', {
        name: /Unified Finance, Inventory & Jewellery Manufacturing ERP/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'ERP Site Navigation' })).toBeInTheDocument();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('renders all planned ERP routes and 404 fallback', () => {
    const routes = [
      ['/product', 'NexusERP Platform Modules'],
      ['/pricing', 'Transparent Enterprise Pricing'],
      ['/about', 'About NexusERP'],
      ['/contact', /Request a Demo/i],
      ['/brochure', /NexusERP 2026 Product/i],
      ['/unknown-erp-page', 'Page not found'],
    ];

    for (const [path, heading] of routes) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[path]}>
          <ErpRoutes />
        </MemoryRouter>
      );
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
      unmount();
    }
  });
});
