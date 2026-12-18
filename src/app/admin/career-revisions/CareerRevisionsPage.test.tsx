import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CareerRevisionsPage from './page';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/client', () => ({ xtaraApi: { get } }));

const response = (collection: string, title?: string, status = 'inReview') => ({
  view: 'career-revisions', collection, items: title ? [{
    title, status, recordId: 'sample', versionId: collection + '__sample__v000002',
    revision: 2, updatedAt: '2026-12-18',
  }] : [],
});

it('links both collections to the existing editors and separates approved work', async () => {
  get.mockResolvedValueOnce(response('dream_careers', 'Doctor'))
    .mockResolvedValueOnce(response('future_directions', 'Healthcare', 'approved'));
  render(<CareerRevisionsPage />);
  expect(await screen.findByRole('link', { name: /Doctor/ })).toHaveAttribute('href', '/admin/dream-careers/sample');
  expect(screen.getByRole('link', { name: /Healthcare/ })).toHaveAttribute('href', '/admin/future-directions/sample');
  expect(screen.getByText('Approved')).toBeVisible();
  expect(screen.getByText('In review')).toBeVisible();
});

it('fails closed on a legacy response, then retries both collections', async () => {
  get.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce(response('future_directions'))
    .mockResolvedValueOnce(response('dream_careers')).mockResolvedValueOnce(response('future_directions'));
  render(<CareerRevisionsPage />);
  expect(screen.getByRole('status')).toBeVisible();
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText('No pending career revisions.');
});
