import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import GuidanceTable from './GuidanceTable';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), role: 'super_admin' }));
vi.mock('@/lib/api/client', () => ({ xtaraApi: api }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'staff' }, userProfile: { adminRole: api.role } }) }));

function setup(collection: 'dream_careers' | 'future_directions', count = 6, jobState = 'queued', approvedBatch = false) {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: 'r' + i, translations: { en: { title: 'Name ' + i, summary: 'Summary' } }, status: i === 4 ? 'retired' : 'published',
  }));
  const versions = rows.map(({ id, translations }, i) => ({
    recordId: id, collectionName: collection, versionId: 'v-' + id, id: 'v-' + id, revision: 2, updatedAt: '2026-12-29',
    title: translations.en.title, status: i === 2 ? 'approved' : i === 1 ? 'inReview' : 'draft',
    content: {} as Record<string, unknown>, lockVersion: 2, approvedBy: '',
  }));
  if (approvedBatch) for (const i of [2, 104]) Object.assign(versions[i], {
    approvedBy: 'signer', approvedAt: '2027-01-01', status: 'approved',
  });
  api.get.mockImplementation(async (path: string) => {
    if (path.includes('career-refinement')) return { items: [{ collection, recordId: 'r3', versionId: 'v-r3', state: jobState, requestId: 'req', requirements: [] }] };
    if (path.includes('career-revisions')) return { view: 'career-revisions', collection, items: structuredClone(versions) };
    if (path.includes('/career_sources/')) return { id: 'pending', status: 'draft', published: false };
    if (path.endsWith('/versions')) return { active: structuredClone(versions.find(v => v.recordId === path.split('/').at(-2))) };
    const query = new URL(path, window.location.origin).searchParams;
    const page = Number(query.get('page')), size = Number(query.get('pageSize'));
    const filtered = rows.filter(row => row.translations.en.title.includes(query.get('search') || ''));
    return { items: filtered.slice((page - 1) * size, page * size), page, total: filtered.length, totalPages: Math.ceil(filtered.length / size) };
  });
  api.post.mockImplementation(async (path: string, body: { lockVersion: number }, options: { expectedUserId: string }) => {
    const v = versions.find(item => item.id === path.split('/').at(-2))!;
    if (body.lockVersion !== v.lockVersion || options.expectedUserId !== 'staff') throw new Error('Wrong approval binding');
    v.lockVersion++;
    v.status = path.endsWith('/submit') ? 'inReview' : 'approved';
    if (v.status === 'approved') v.approvedBy = 'staff';
    return structuredClone(v);
  });
  render(<GuidanceTable collection={collection} />);
  return versions;
}
const select = (i: number) => screen.findByRole('checkbox', { name: 'Select Name ' + i });
const approve = () => fireEvent.click(screen.getByRole('button', { name: 'Approve selected' }));
beforeEach(() => {
  window.history.replaceState(null, '', '/admin/dream-careers');
  api.get.mockReset(); api.post.mockReset(); api.role = 'super_admin';
});

it.each(['dream_careers', 'future_directions'] as const)('approves only checked %s versions and reads them back', async collection => {
  setup(collection);
  fireEvent.click(await select(0));
  expect(screen.getByRole('checkbox', { name: /Select all/ })).toBePartiallyChecked();
  fireEvent.click(await select(1));
  expect(screen.getByText('2 selected')).toBeVisible();
  approve();
  await screen.findByText('2 approved. Nothing published.');
  expect(api.post.mock.calls.map(call => call[0].split('/').slice(-2).join('/')).sort()).toEqual(['v-r0/approve', 'v-r0/submit', 'v-r1/approve']);
  expect(await screen.findAllByRole('row', { name: /v2 · Approved/ })).toHaveLength(3);
  expect(screen.queryByRole('button', { name: 'Approve selected' })).toBeNull();
});

it('selects eligible records across pages, preserves exclusions and clears on filters', async () => {
  setup('dream_careers', 105);
  await select(0);
  fireEvent.click(screen.getByRole('checkbox', { name: /Select all/ }));
  await screen.findByText('17 selected');
  fireEvent.click(screen.getByText('Select all results'));
  await screen.findByText('102 selected');
  fireEvent.click(await select(0));
  fireEvent.click(screen.getByText('Next'));
  expect(await select(20)).toBeChecked();
  fireEvent.click(await select(20));
  expect(screen.getByText('100 selected')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Publication status'), { target: { value: 'published' } });
  expect(await select(0)).not.toBeChecked();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Name 10' } });
  fireEvent.click(await screen.findByText('Select all'));
  expect(screen.getByText('6 selected')).toBeVisible();
  fireEvent.click(screen.getByText('Clear'));
  expect(screen.queryByText('Approve selected')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});

it.each(['dream_careers', 'future_directions'] as const)('signs %s without publishing linked sources and skips changed drafts', async collection => {
  const versions = setup(collection);
  fireEvent.click(await screen.findByText('Select all'));
  expect(screen.getByText('3 selected')).toBeVisible();
  versions[0].updatedAt += 'T01:00:00Z';
  versions[5].content = { provenance: { sourceIds: ['pending'] } };
  approve();
  await screen.findByText('2 approved. 1 needs attention. Nothing published.');
  expect(screen.getByText(/Version changed/)).toBeVisible();
  expect(api.post.mock.calls.map(call => call[0].split('/').at(-1)).sort()).toEqual(['approve','approve','submit']);
  expect(api.post.mock.calls.some(call => call[0].includes('career_sources'))).toBe(false);
});

it('allows admins to approve in-review versions only', async () => {
  api.role = 'admin';
  setup('future_directions');
  await select(1);
  expect(screen.queryByLabelText('Select Name 0')).toBeNull();
  fireEvent.click(screen.getByText('Select all'));
  expect(screen.getByText('1 selected')).toBeVisible();
});
it('keeps bulk actions hidden from editors', async () => {
  api.role = 'editor';
  setup('dream_careers');
  await screen.findAllByText('v2 · In review');
  expect(screen.queryByRole('checkbox')).toBeNull();
});
it('does not report success when the readback does not match the signer', async () => {
  const versions = setup('future_directions');
  fireEvent.click(await select(1));
  api.post.mockImplementationOnce(async () => { versions[1].status = 'approved'; versions[1].lockVersion++; return versions[1]; });
  approve();
  await waitFor(() => expect(screen.getByText(/0 approved. 1 needs attention/)).toBeVisible());
  expect(api.post).toHaveBeenCalledTimes(1);
});

it('keeps approvals separate from publication and stops at missing evidence', async () => {
  const versions = setup('dream_careers', 105);
  const approved = versions[2];
  Object.assign(approved, { approvedBy: 'reviewer', approvedAt: approved.updatedAt,
    content: { studentGuide: { careerId: approved.recordId, locale: 'en', schemaVersion: 1,
      provenance: { sourceVersion: 'editor-123abcd-' + 'a'.repeat(64) } } } });
  const original = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (path: string) => path.includes('review-evidence')
    ? { versionId: approved.id, status: 'approved', lockVersion: approved.lockVersion,
        coverage: { complete: false, blockers: ['Review the guide sources'] } } : original(path));
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  try {
    fireEvent.click(await select(0));
    fireEvent.click(screen.getByRole('button', { name: 'Publish English guides' }));
    await select(2);
    expect(screen.queryByRole('button', { name: 'Approve selected' })).toBeNull();
    fireEvent.click(screen.getByText('Select all results'));
    await screen.findByText('1 selected');
    fireEvent.click(screen.getByText('Publish selected'));
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Publish selected'));
    await screen.findByText(/Review the guide sources/);
    expect(api.post).not.toHaveBeenCalled();
  } finally { confirm.mockRestore(); }
});

it('allows the saved draft when an earlier refinement has stopped', async () => {
  setup('dream_careers', 6, 'blocked');
  fireEvent.click(await select(3));
  approve();
  await screen.findByText('1 approved. Nothing published.');
  expect(api.post.mock.calls.map(call => call[0].split('/').at(-1))).toEqual(['submit', 'approve']);
});

it('retains the source check for other admins', async () => {
  api.role = 'admin';
  const versions = setup('future_directions');
  versions[1].content = { provenance: { sourceIds: ['pending'] } };
  fireEvent.click(await select(1));
  approve();
  await screen.findByText(/Review the linked source/);
  expect(api.post).not.toHaveBeenCalled();
});

it.each(['dream_careers', 'future_directions'] as const)('runs one-time publication only for approved %s across pages', async collection => {
  const versions = setup(collection, 105, 'queued', true);
  const published = new Set<string>();
  const original = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (path: string) => {
    const id = path.split('/').at(-2)!;
    if (path.endsWith('/versions') && published.has(id)) {
      const saved = versions.find(v => v.recordId === id)!;
      return { live: { ...saved, status: 'live', lockVersion: 3, promotedBy: 'staff',
        content: { versionControl: { provisionalEnglish: true, liveVersionId: saved.id } } } };
    }
    return original(path);
  });
  api.post.mockImplementation(async (path, body, options) => {
    if (path !== '/admin/content/approved-english-release' || body.collection !== collection ||
        options.expectedUserId !== 'staff' || body.lockVersion !== 2 || body.batchId !== 'english-20270101') throw new Error();
    published.add(body.recordId);
    return { ...body, lockVersion: 3, status: 'live', provisional: true };
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  try {
    fireEvent.click(await select(0));
    const mode = screen.getByRole('button', { name: 'Publish provisional English' });
    fireEvent.click(mode);
    await select(2);
    expect(screen.queryByRole('button', { name: 'Approve selected' })).toBeNull();
    expect(screen.queryByLabelText('Select Name 1')).toBeNull();
    fireEvent.click(screen.getByText('Select all results'));
    await screen.findByText('2 selected');
    fireEvent.click(screen.getByText('Publish selected'));
    expect(confirm.mock.calls[0][0]).toMatch(/provisional label.*Pending sources stay pending.*translations are preserved/);
    expect(mode).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Publish selected'));
    await screen.findByText(/2 published as provisional English/);
    expect(published).toEqual(new Set(['r2', 'r104']));
    expect(api.post).toHaveBeenCalledTimes(2);
  } finally { confirm.mockRestore(); }
});

it('clears selected approvals when switching from strict to provisional publication', async () => {
  setup('dream_careers');
  fireEvent.click(await screen.findByText('Publish English guides'));
  fireEvent.click(await select(2));
  fireEvent.click(screen.getByText('Publish provisional English'));
  expect(screen.queryByText('Publish selected')).toBeNull();
  expect(screen.getByText('Publish English guides')).toHaveAttribute('aria-pressed', 'false');
  expect(api.post).not.toHaveBeenCalled();
});

it.each(['admin', 'editor'])('hides the one-time release from %s accounts', async role => {
  api.role = role;
  setup('dream_careers');
  await screen.findByText('Name 1');
  expect(screen.queryByText('Publish provisional English')).toBeNull();
});
