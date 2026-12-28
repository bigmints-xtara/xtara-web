import { beforeEach, expect, it, vi } from 'vitest';
import type { CuratedCareerSource } from '@/types/curated-career';
import { approveAndPublishSource, linkedSourceIds } from './career-source-review';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api/client', () => ({ xtaraApi: api }));
const id = 'reference';
const draft: CuratedCareerSource = {
  id, slug: id, version: 1, recordType: 'career_source', schemaVersion: 1,
  label: 'Art handbook', organization: 'School board', url: 'https://example.org/art',
  status: 'draft', published: false, inReview: false, lastVerifiedAt: '2026-12-12', review: {},
};
const review = { reviewedBy: 'admin', reviewedAt: '2026-12-20' };
const reviewed = { ...draft, status: 'inReview' as const, review, inReview: true };
const live = { ...reviewed, version: 2, status: 'published' as const, published: true, inReview: false };
const approval = { approved: [{ id, ...review }], failed: [] };
beforeEach(() => { api.get.mockReset(); api.post.mockReset(); });

it('includes authority sources and deduplicates references without changing the order', () => {
  expect(linkedSourceIds({ sourceIds: [id, 'other'], provenance: { sourceIds: [id] },
    regulation: { authoritySourceIds: ['other', 'board'] } })).toEqual([id, 'other', 'board']);
});

it.each([{ ...draft, url: 'https://changed.example' }, { ...draft, version: 2 }, null, live])(
  'refuses missing or changed sources before recording a decision', async current => {
    api.get.mockResolvedValueOnce(current);
    await expect(approveAndPublishSource(draft)).rejects.toThrow('changed');
    expect(api.post).not.toHaveBeenCalled();
  },
);

it.each([{ ...reviewed, label: 'Changed title' }, { ...reviewed, review: { ...review, reviewedBy: 'other' } }, draft])(
  'stops before publication when saved approval differs from the receipt', async saved => {
    api.get.mockResolvedValueOnce(draft).mockResolvedValueOnce(saved);
    api.post.mockResolvedValueOnce(approval);
    await expect(approveAndPublishSource(draft)).rejects.toThrow('verified');
    expect(api.post).toHaveBeenCalledTimes(1);
  },
);

it('resumes after partial failure without recording approval twice', async () => {
  api.get.mockResolvedValueOnce(draft).mockResolvedValueOnce(reviewed).mockResolvedValueOnce(reviewed).mockResolvedValueOnce(live);
  api.post.mockResolvedValueOnce(approval).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id, published: true });
  await expect(approveAndPublishSource(draft)).rejects.toThrow('offline');
  await expect(approveAndPublishSource(reviewed)).resolves.toMatchObject(live);
  expect(api.post.mock.calls.map(([path]) => path)).toEqual([
    '/admin/content/career_sources/approve', '/admin/content/career_sources/reference/publish', '/admin/content/career_sources/reference/publish',
  ]);
});

it.each([reviewed, { ...live, version: 1 }, { ...live, version: 3 }, { ...live, url: 'https://other.example' }, { ...live, review: {} }])(
  'does not report success on a mismatched publication readback', async saved => {
    api.get.mockResolvedValueOnce(reviewed).mockResolvedValueOnce(saved);
    api.post.mockResolvedValueOnce({ id, published: true });
    await expect(approveAndPublishSource(reviewed)).rejects.toThrow('verify');
  },
);
