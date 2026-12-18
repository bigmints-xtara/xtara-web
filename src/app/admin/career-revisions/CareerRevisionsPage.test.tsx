import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CareerRevisionsPage from './page';

const send = vi.hoisted(() => vi.fn());
vi.mock('@/lib/local-career', async (load) => ({
  ...await load<typeof import('@/lib/local-career')>(), sendLocalProposal: send,
}));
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

it('requires an explicit submission after local file selection and rejects malformed input', async () => {
  get.mockResolvedValueOnce(response('dream_careers')).mockResolvedValueOnce(response('future_directions'));
  render(<CareerRevisionsPage />);
  await screen.findByText('No pending career revisions.');
  const input = screen.getByLabelText('Submit a local proposal');
  fireEvent.change(input, { target: { files: [{ size: 10, text: async () => '{}' }] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('valid local career proposal');
  const file = { size: 200, text: async () => JSON.stringify({
    format: 'xtara-career-1', id: 'software-developer', kind: 'guide', revision: 2, changes: {}, sources: [],
  }) };
  fireEvent.change(input, { target: { files: [file] } });
  expect(await screen.findByRole('button', { name: 'Submit for review' })).toBeEnabled();
  expect(screen.getByText(/software-developer/)).toBeVisible();
});

it('clears only a successfully submitted file and retains the second selection', async () => {
  get.mockResolvedValueOnce(response('dream_careers')).mockResolvedValueOnce(response('future_directions'))
    .mockResolvedValueOnce(response('dream_careers', 'Software')).mockResolvedValueOnce(response('future_directions'));
  send.mockResolvedValueOnce('v3');
  render(<CareerRevisionsPage />);
  await screen.findByText('No pending career revisions.');
  const file = (kind: string, id: string) => ({ name: id + '.json', size: 200, text: async () => JSON.stringify({
    format: 'xtara-career-1', id, kind, revision: 1, changes: {}, sources: [],
  }) });
  const input = () => screen.getByLabelText<HTMLInputElement>('Submit a local proposal');
  fireEvent.change(input(), { target: { files: [file('guide', 'software-developer')] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Submit for review' }));
  await screen.findByText('In review · v3');
  const second = file('direction', 'digital-and-computing');
  fireEvent.change(input(), { target: { files: [second] } });
  await screen.findByText(/digital-and-computing/);
  expect(input().files?.[0]).toBe(second);
  expect(send).toHaveBeenCalledTimes(1);
});
