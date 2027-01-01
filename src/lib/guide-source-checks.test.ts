import { describe, expect, it, vi, beforeEach } from 'vitest';
import { type CareerContentVersion } from './career-content-versions';
import { canCheckGuide, saveGuideSourceChecks, sourceNeedsCheck } from './guide-source-checks';

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('@/lib/api/client', () => ({ xtaraApi: api }));
const source = { id: 'work', label: 'Job', organization: 'Example', reviewStatus: 'pending' as const, url: 'https://example.org/job' };
const guide = { careerId: 'researcher', schemaVersion: 1, locale: 'en', provenance: { sourceVersion: 'editor-1234abc-' + 'a'.repeat(64) },
  sources: [source, { ...source, id: 'pay' }] };
const draft: CareerContentVersion = { id: 'v3', revision: 3, recordId: 'researcher', collectionName: 'dream_careers', schemaVersion: 1,
  status: 'draft', lockVersion: 5, content: { studentGuide: guide, translations: { en: { title: 'User research' } } }, createdBy: 'writer', updatedBy: 'writer', createdAt: '', updatedAt: '', basedOnVersionId: null };
const serverTime = '2027-01-01T10:00:00.000Z';
const reviewer = 'admin-one';
const read = (row = draft) => api.get.mockImplementationOnce(async (_, request) => {
  expect(request).toMatchObject({ expectedUserId: reviewer, cache: 'no-store' });
  request.onServerDate?.(new Date(serverTime).toUTCString());
  return { active: row };
});

describe('English source checks', () => {
  beforeEach(() => { vi.resetAllMocks(); });
  it('saves only selected draft sources at server time and reads the active revision back', async () => {
    read();
    api.patch.mockImplementationOnce(async (_, { content, lockVersion }, options) => {
      expect(options).toEqual({ expectedUserId: reviewer });
      expect(lockVersion).toBe(5);
      expect(content).toEqual({ ...draft.content, studentGuide: { ...guide, sources: [
        { ...source, reviewStatus: 'reviewed', lastVerifiedAt: serverTime }, guide.sources[1]] } });
      const saved = { ...draft, content, updatedBy: reviewer, lockVersion: 6 };
      read(saved);
      return saved;
    });
    expect((await saveGuideSourceChecks(draft, ['work'], reviewer)).lockVersion).toBe(6);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(source.reviewStatus).toBe('pending');
  });
  it('never changes approved, submitted, stale or unselected records', async () => {
    for (const status of ['inReview','approved','live'] as const)
      await expect(saveGuideSourceChecks({ ...draft, status }, ['work'], reviewer)).rejects.toThrow();
    for (const ids of [[], ['work','work'], ['unknown']]) {
      if (ids[0] === 'unknown') read();
      await expect(saveGuideSourceChecks(draft, ids, reviewer)).rejects.toThrow();
    }
    read({ ...draft, lockVersion: 9 });
    await expect(saveGuideSourceChecks(draft, ['work'], reviewer)).rejects.toThrow();
    expect(api.patch).not.toHaveBeenCalled();
  });
  it('requires an independent matching readback', async () => {
    read(); read();
    api.patch.mockImplementationOnce(async (_, { content }) => ({ ...draft, content, updatedBy: reviewer, lockVersion: 6 }));
    await expect(saveGuideSourceChecks(draft, ['work'], reviewer)).rejects.toThrow(/verify/);
  });
  it('excludes expired, rejected and invalid links and localized guides', () => {
    expect(sourceNeedsCheck({ ...source, staleAfter: '2001-02-02' })).toBe(false);
    expect(sourceNeedsCheck({ ...source, reviewStatus: 'rejected' })).toBe(false);
    expect(sourceNeedsCheck({ ...source, url: 'javascript:alert(0)' })).toBe(false);
    expect(canCheckGuide({ ...draft, content: { ...draft.content, studentGuideTranslations: { hi: {} } } })).toBe(false);
  });
});
