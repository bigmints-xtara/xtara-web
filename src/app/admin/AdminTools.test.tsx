import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import AdminAnalyticsPage from './analytics/page';
import AdminResourcesPage from './resources/page';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/client', () => ({ xtaraApi: { get } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'fixture' } }) }));
beforeEach(() => get.mockReset());

it('labels the bounded report and switches periods without retaining previous totals', async () => {
  get.mockResolvedValueOnce({ included: 500, total: 764, until: '2026-12-19T00:00:00Z',
    groups: [{ kind: 'stories', impression: 410, start: 75, dismiss: 15 }] })
    .mockResolvedValueOnce({ groups: [], total: 0, included: 0 });
  render(<AdminAnalyticsPage />);
  expect(await screen.findByText(/latest 500 of 764/)).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /Stories/ })).toHaveTextContent('75');
  fireEvent.click(screen.getByText('30 days'));
  expect(await screen.findByText(/No recommendation activity/)).toBeInTheDocument();
  expect(get).toHaveBeenLastCalledWith('/api/v1/admin/analytics?days=30', { expectedUserId: 'fixture' });
  expect(screen.queryByRole('table')).toBeNull();
});

it('offers retry after a failed activity request', async () => {
  get.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ groups: [], total: 0, included: 0 });
  render(<AdminAnalyticsPage />);
  fireEvent.click(await screen.findByText('Try again'));
  expect(await screen.findByText(/No recommendation activity/)).toBeInTheDocument();
});

const career = { id: 'nurse', slug: 'nurse', translations: { en: { title: 'Nurse' } } };
const result = { items: [career], total: 1, totalPages: 1 };
it('opens career resources and preserves the search on return', async () => {
  get.mockResolvedValueOnce(result).mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ careerId: 'nurse', items: [{ id: 'research', title: 'Research', url: 'https://example.com/' }], truncated: true, invalidIds: ['invalid'] })
    .mockResolvedValueOnce(result);
  render(<AdminResourcesPage />);
  await screen.findByText('Nurse');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nur' } });
  fireEvent.click(await screen.findByText('Nurse'));
  expect(await screen.findByRole('link', { name: /Research/ })).toHaveAttribute('href', 'https://example.com/');
  expect(screen.getByRole('link', { name: 'Open guide' })).toHaveAttribute('href', '/admin/dream-careers/nurse');
  expect(screen.getByRole('status')).toHaveTextContent('first 50');
  fireEvent.click(screen.getByText('All careers'));
  expect(screen.getByRole('searchbox')).toHaveValue('nur');
});
it('never displays links for another career or untrusted protocols', async () => {
  get.mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ careerId: 'wrong', items: [], invalidIds: [] })
    .mockResolvedValueOnce({ careerId: 'nurse', items: [{ url: 'javascript:void(0)' }], invalidIds: [] });
  render(<AdminResourcesPage />);
  fireEvent.click(await screen.findByText('Nurse'));
  fireEvent.click(await screen.findByText('Try again'));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.getAllByRole('link')).toHaveLength(1);
});
it('opens existing editors for sources and good reads, including creation', async () => {
  get.mockResolvedValueOnce({ items: [], total: 0 })
    .mockResolvedValueOnce({ items: [{ id: 'dept', label: 'Education office' }] })
    .mockResolvedValueOnce({ items: [{ id: 'art', title: 'Drawing' }] });
  render(<AdminResourcesPage />);
  await screen.findByText('No records yet.');
  fireEvent.click(screen.getByText('Sources'));
  expect(await screen.findByRole('link', { name: /Education office/ })).toHaveAttribute('href', '/admin/career-sources/dept');
  expect(screen.getByText('New source')).toHaveAttribute('href', '/admin/career-sources/new');
  fireEvent.click(screen.getByText('Good reads'));
  expect(await screen.findByRole('link', { name: /Drawing/ })).toHaveAttribute('href', '/admin/good-reads/art');
  expect(screen.getByText('New good read')).toHaveAttribute('href', '/admin/good-reads/new');
});
