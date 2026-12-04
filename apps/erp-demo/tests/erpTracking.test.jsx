import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErpRoutes } from '../src/App.jsx';
import { apiClient } from '../src/services/apiClient.js';

const DEMO_COMPANIES = [
  { id: '65f1b0000000000000000001', name: 'Aura Jewels Pvt Ltd' },
  { id: '65f1b0000000000000000002', name: 'Lumina Retail Ltd' },
];

describe('NexusERP Demo Switcher, Activity Tracking & Enquiry Flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it('loads Demo Company Switcher, handles error + retry, selects company, and resets session', async () => {
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockRejectedValueOnce(new Error('API offline'))
      .mockResolvedValueOnce({ success: true, data: { companies: DEMO_COMPANIES } });

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      success: true,
      data: { deduplicated: false, intentScore: 5 },
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <ErpRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText('Demo companies unavailable')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    const select = await screen.findByLabelText('Select Demo Company');
    expect(getSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('option', { name: 'Aura Jewels Pvt Ltd' })).toBeInTheDocument();

    // No event emitted while Anonymous
    expect(postSpy).not.toHaveBeenCalled();

    // Select demo company -> triggers homepage_visit
    fireEvent.change(select, { target: { value: DEMO_COMPANIES[0].id } });

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledTimes(1);
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/activities/ingest',
      expect.objectContaining({
        eventType: 'homepage_visit',
        demoCompanyId: DEMO_COMPANIES[0].id,
      })
    );

    // Reset session generates a new sessionId and triggers homepage_visit for the new session
    fireEvent.click(screen.getByRole('button', { name: 'Reset Session' }));
    expect(screen.getByText('New session started')).toBeInTheDocument();

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('handles brochure download with retry preserving idempotencyKey', async () => {
    window.sessionStorage.setItem('mp_erp_demo_company_id', DEMO_COMPANIES[0].id);
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      success: true,
      data: { companies: DEMO_COMPANIES },
    });

    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockRejectedValueOnce(new Error('Temporary network error'))
      .mockResolvedValueOnce({
        success: true,
        data: { deduplicated: false, intentScore: 15 },
      });

    render(
      <MemoryRouter initialEntries={['/brochure']}>
        <ErpRoutes />
      </MemoryRouter>
    );

    await screen.findByLabelText('Select Demo Company');

    fireEvent.click(screen.getByRole('button', { name: 'Download PDF Brochure' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Temporary network error');

    const firstKey = postSpy.mock.calls[0][1].idempotencyKey;

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('+15 intent points');
    });

    const retryKey = postSpy.mock.calls[1][1].idempotencyKey;
    expect(retryKey).toBe(firstKey);
  });

  it('validates contact form, preserves idempotencyKey on retry, and submits enquiry', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      success: true,
      data: { companies: DEMO_COMPANIES },
    });

    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockRejectedValueOnce({ status: 429, message: 'Rate limited' })
      .mockResolvedValueOnce({
        success: true,
        data: { deduplicated: false, isVerifiedCompany: false },
      });

    render(
      <MemoryRouter initialEntries={['/contact']}>
        <ErpRoutes />
      </MemoryRouter>
    );

    await screen.findByLabelText('Select Demo Company');

    // Submit empty -> client validation errors
    fireEvent.click(screen.getByRole('button', { name: 'Submit Enquiry' }));
    expect(await screen.findByText('Full name is required.')).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Rohan Mehta' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), {
      target: { value: 'rohan@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText(/Company Name/i), {
      target: { value: 'Apex Gems Co.' },
    });
    fireEvent.change(screen.getByLabelText(/Enquiry Topic/i), {
      target: { value: 'Demo Request' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Submit Enquiry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many requests/i);

    const firstKey = postSpy.mock.calls[0][1].idempotencyKey;

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Sales Manager review/i);
    });

    expect(postSpy.mock.calls[1][1].idempotencyKey).toBe(firstKey);
  });
});
