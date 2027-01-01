import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isApprovedEditorGuide, type CareerContentVersion } from './career-content-versions';
import { processSelection } from './career-approval';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api/client', () => ({ xtaraApi: api }));

const row = { collection: 'dream_careers' as const, recordId: 'pilot', versionId: 'dream_careers__pilot__v000003',
  status: 'approved' as const, updatedAt: '2027-01-01T12:03:00Z', revision: 3, title: 'Pilot' };
const guide = { schemaVersion: 1, locale: 'en', careerId: 'pilot',
  provenance: { sourceVersion: 'editor-123abcd-' + 'b'.repeat(64) } };
const active: CareerContentVersion = { id: row.versionId, collectionName: row.collection, schemaVersion: 1,
  recordId: row.recordId, updatedAt: row.updatedAt, revision: 3, basedOnVersionId: 'dream_careers__pilot__v000002',
  approvedBy: 'reviewer', approvedAt: row.updatedAt, status: 'approved', lockVersion: 10,
  createdAt: row.updatedAt, createdBy: 'author', updatedBy: 'reviewer', content: { studentGuide: guide } };
const snapshot = { versionId: active.id, status: 'approved', lockVersion: 10, coverage: { complete: true, blockers: [] } };
const live = { ...active, lockVersion: 11, promotedBy: 'publisher', status: 'live' };
const publish = () => processSelection('dream_careers', [row], 'publisher', new AbortController().signal, vi.fn(), true);
beforeEach(() => { api.get.mockResolvedValueOnce({ active }); });
afterEach(() => { vi.resetAllMocks(); });

it('scopes editor publication to signed English guides with no other guide locales', () => {
  expect(isApprovedEditorGuide(active)).toBe(true);
  expect(isApprovedEditorGuide({ ...active, approvedBy: undefined })).toBe(false);
  expect(isApprovedEditorGuide({ ...active, status: 'inReview' })).toBe(false);
  expect(isApprovedEditorGuide({ ...active, content: { studentGuide: guide, studentGuideTranslations: { hi: {} } } })).toBe(false);
  expect(isApprovedEditorGuide({ ...active, content: { studentGuide: { ...guide, careerId: 'other' } } })).toBe(false);
});
it('keeps incomplete and stale review results out of the release', async () => {
  api.get.mockResolvedValueOnce({ ...snapshot, coverage: { complete: false, blockers: ['Review sources'] } });
  expect(await publish()).toMatchObject([{ reason: 'Review sources' }]);
  api.get.mockResolvedValueOnce({ active }).mockResolvedValueOnce({ ...snapshot, lockVersion: 11 });
  expect(await publish()).toHaveLength(1);
  expect(api.post).not.toHaveBeenCalled();
});
it('uses a locked, authenticated release and confirms a lost response against live history', async () => {
  api.get.mockResolvedValueOnce(snapshot).mockResolvedValueOnce({ live });
  api.post.mockRejectedValueOnce(new Error('Lost response'));
  expect(await publish()).toEqual([]);
  expect(api.get.mock.calls[1][0]).toContain('?scope=english-guide');
  expect(api.post).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/promote-english-guide$/), { lockVersion: 10 }, { expectedUserId: 'publisher' });
});
it('reports a different live version even when the write says it succeeded', async () => {
  api.get.mockResolvedValueOnce(snapshot).mockResolvedValueOnce({ live: { ...live, id: 'other' } });
  api.post.mockResolvedValueOnce(live);
  expect(await publish()).toHaveLength(1);
});
