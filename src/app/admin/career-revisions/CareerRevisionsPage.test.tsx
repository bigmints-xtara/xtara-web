import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CareerRevisionsPage from './page';

const queue = vi.hoisted(() => vi.fn().mockResolvedValue({ items: [] }));
const get = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/client', () => ({ xtaraApi: { get: (path: string) => path === '/admin/career-refinement' ? queue() : get(path) } }));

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
  expect(screen.getByText('Approved', { selector: 'span' })).toBeVisible();
  expect(screen.getByText('In review', { selector: 'span' })).toBeVisible();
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

it('shows a claimed request once with the latest instructions and no upload', async () => {
  get.mockResolvedValueOnce(response('dream_careers', 'Doctor', 'draft')).mockResolvedValueOnce(response('future_directions'));
  queue.mockResolvedValueOnce({items:[{title:'Doctor',recordId:'sample',collection:'dream_careers',
    versionId:'dream_careers__sample__v000002',requestId:'one',state:'processing',tool:'Hermes',requirements:['First','Explain training.']}]});
  render(<CareerRevisionsPage />);
  await screen.findByText('In progress', { selector: 'span' });
  expect(screen.getByText('Explain training.')).toBeVisible();
  expect(screen.getByText('Hermes')).toBeVisible();
  expect(screen.getAllByText('Doctor')).toHaveLength(1);
  expect(screen.queryByText('No pending career revisions.')).toBeNull();
  expect(screen.queryByLabelText(/proposal/)).toBeNull();
});

it('combines search and status across collections and restores results without a reload', async () => {
  get.mockResolvedValueOnce(response('dream_careers', 'Doctor'))
    .mockResolvedValueOnce(response('future_directions', 'Healthcare', 'approved'));
  render(<CareerRevisionsPage />);
  await screen.findByRole('link', { name: /Doctor/ });
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' DOC ' } });
  expect(screen.queryByText('Healthcare')).toBeNull();
  fireEvent.change(screen.getByLabelText('Revision status'), { target: { value: 'approved' } });
  expect(screen.getByText('No matching revisions.')).toBeVisible();
  fireEvent.click(screen.getByText('Clear filters'));
  expect(screen.getByText('Healthcare')).toBeVisible();
  expect(screen.getByText('Doctor')).toBeVisible();
});
