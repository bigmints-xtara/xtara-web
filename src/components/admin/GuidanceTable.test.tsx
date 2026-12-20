import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import GuidanceTable from './GuidanceTable';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/client', () => ({ xtaraApi: { get } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'admin' } }) }));

const record = {
  id: 'art', status: 'published', version: 3,
  translations: { en: { title: 'Art', summary: 'Create' }, ml: { title: 'കല' } },
};
const version = { recordId: 'art', versionId: 'working', revision: 4, status: 'draft' };

beforeEach(() => {
  window.history.replaceState(null, '', '/admin/future-directions');
  get.mockReset().mockImplementation(async (path: string) => {
    if (path.includes('career-refinement')) return { items: [{
      ...version, collection: 'future_directions', requestId: 'job', state: 'queued', requirements: ['Clarify'],
    }] };
    if (path.includes('career-revisions')) return {
      view: 'career-revisions', collection: 'future_directions', items: [version],
    };
    const params = new URL(path, window.location.origin).searchParams;
    return { items: params.get('search') ? [] : [record], page: Number(params.get('page')), total: 21, totalPages: 2 };
  });
});

it('shows publication and work separately with one link and language coverage per record', async () => {
  render(<GuidanceTable collection="future_directions" />);
  expect(await screen.findByRole('link', { name: 'Art' })).toHaveAttribute('href', '/admin/future-directions/art');
  const table = screen.getByRole('table', { name: 'Career directions' });
  expect(table).toHaveTextContent('Published');
  expect(table).toHaveTextContent('v4 · Queued');
  expect(table).toHaveTextContent('English title and summary: Mapped');
  expect(table).toHaveTextContent('Malayalam title and summary: Partial');
  expect(table).toHaveTextContent('Tamil title and summary: Missing');
});

it('pages and filters on the server and resets an empty search', async () => {
  render(<GuidanceTable collection="future_directions" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
  await screen.findByText('2 of 2');
  fireEvent.change(screen.getByLabelText('Publication status'), { target: { value: 'draft' } });
  await screen.findByText('1 of 2');
  expect(get).toHaveBeenLastCalledWith(expect.stringMatching(/page=1&.*filter.status=draft/));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'absent' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Reset filters' }));
  await screen.findByText('Art');
  expect(screen.getByLabelText('Publication status')).toHaveValue('');
  expect(screen.getByRole('searchbox')).toHaveValue('');
});

it('keeps career details accessible when revisions fail and retries the list independently of edits', async () => {
  let failed = true;
  get.mockImplementation(async (path: string) => {
    if (path.includes('career-refinement')) return { items: [] };
    if (path.includes('career-revisions') || failed) throw new Error('Unavailable');
    return { items: [record] };
  });
  render(<GuidanceTable collection="dream_careers" />);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  failed = false;
  fireEvent.click(retry);
  expect(await screen.findByRole('link', { name: 'Art' })).toHaveAttribute('href', '/admin/dream-careers/art');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Revision status unavailable'));
  expect(screen.getByRole('table')).not.toHaveTextContent('v3');
});

it('ignores the previous table URL while navigating to directions and leaves it untouched', async () => {
  const previous = '/admin/dream-careers?page=2&search=Actuarial&filter.status=published';
  window.history.replaceState(null, '', previous);
  render(<GuidanceTable collection="future_directions" />);
  await screen.findByText('Art');
  expect(screen.getByRole('searchbox')).toHaveValue('');
  expect(screen.getByLabelText('Publication status')).toHaveValue('');
  expect(screen.getByText('1 of 2')).toBeVisible();
  expect(window.location.pathname + window.location.search).toBe(previous);
});

it('still restores a bookmarked query for the same table', async () => {
  window.history.replaceState(null, '', '/admin/future-directions?page=2&filter.status=published');
  render(<GuidanceTable collection="future_directions" />);
  await screen.findByText('2 of 2');
  expect(screen.getByLabelText('Publication status')).toHaveValue('published');
});
