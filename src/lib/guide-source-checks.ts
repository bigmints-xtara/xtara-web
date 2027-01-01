import type { CareerProfileSource } from '@/types/dream-career-student-guide';
import { careerContentVersionsApi, type CareerContentVersion } from './career-content-versions';

type Guide = { sources: CareerProfileSource[]; careerId: string; locale: string; schemaVersion: number; provenance?: { sourceVersion?: string } };

export function canCheckGuide(version?: CareerContentVersion) {
  const guide = version?.content?.studentGuide as Guide | undefined;
  const translations = version?.content?.studentGuideTranslations;
  return version?.collectionName === 'dream_careers' && ['draft', 'inReview', 'approved'].includes(version.status)
    && guide?.careerId === version.recordId && guide.locale === 'en' && guide.schemaVersion === 1
    && /^editor-[a-f0-9]{7}-[a-f0-9]{64}$/.test(guide.provenance?.sourceVersion ?? '')
    && (translations === undefined || (!!translations && typeof translations === 'object'
      && !Array.isArray(translations) && !Object.keys(translations).length))
    && Array.isArray(guide.sources) && guide.sources.length > 0;
}

function eligible(source: CareerProfileSource, now: number) {
  if (source.reviewStatus !== 'pending' || !source.id ||
      (source.staleAfter !== undefined && !(Date.parse(source.staleAfter) > now))) return false;
  try {
    const url = new URL(source.url);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

export function sourceNeedsCheck(source: CareerProfileSource) {
  return eligible(source, Date.now());
}

// JSON object key order can change after a database round trip.
function sorted(_key: string, value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value;
}

export async function saveGuideSourceChecks(version: CareerContentVersion, sourceIds: string[], userId: string) {
  const ids = new Set(sourceIds);
  if (!userId?.trim() || !ids.size || ids.size !== sourceIds.length || !canCheckGuide(version) || version.status !== 'draft') {
    throw new Error('Choose pending sources in an active English draft.');
  }
  const { collectionName, recordId } = version;
  const history = (onServerDate?: (date: string | null) => void) =>
    careerContentVersionsApi.history(collectionName, recordId, { expectedUserId: userId, onServerDate });
  let now = NaN;
  const { active } = await history(date => { now = Date.parse(date ?? ''); });
  const matches = (row: CareerContentVersion | null, lock: number) =>
    row?.id === version.id && row.collectionName === collectionName && row.recordId === recordId &&
    row.revision === version.revision && row.status === 'draft' && row.lockVersion === lock;
  if (!active || !matches(active, version.lockVersion) || !Number.isFinite(now) ||
      JSON.stringify(active.content, sorted) !== JSON.stringify(version.content, sorted)) {
    throw new Error('Unable to confirm the current draft and server time. Refresh and check the draft again.');
  }
  const guide = active.content.studentGuide as Guide;
  const selected = guide.sources.filter(source => ids.has(source.id));
  if (selected.length !== ids.size || new Set(selected.map(s => s.id)).size !== ids.size ||
      selected.some(source => !eligible(source, now))) throw new Error('Check each selected source again. A source is unavailable or no longer pending.');
  const next = { ...guide, sources: guide.sources.map(source => ids.has(source.id)
    ? { ...source, reviewStatus: 'reviewed', lastVerifiedAt: new Date(now).toISOString() } : source) };
  const saved = await careerContentVersionsApi.saveDraft(collectionName, recordId, active,
    { ...active.content, studentGuide: next }, userId);
  const { active: confirmed } = await history();
  if (!confirmed || ![saved, confirmed].every(row => matches(row, active.lockVersion + 1) && row.updatedBy === userId &&
      JSON.stringify(row.content.studentGuide, sorted) === JSON.stringify(next, sorted))) {
    throw new Error('Could not verify the saved source checks. Refresh before retrying.');
  }
  return confirmed;
}
