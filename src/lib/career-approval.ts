import { xtaraApi } from '@/lib/api/client';
import { getReviewSnapshot } from './career-review-evidence';
import { careerContentVersionsApi, isEnglishGuideRelease, isEnglishCatalogueGuideCandidate, type CareerContentVersion } from './career-content-versions';
import { linkedSourceIds, isPublished, readSource } from './career-source-review';
import type { Revision } from './career-revisions';
import type { CareerCollection } from './career-refinement';

// Keep both audited transitions behind one decision. Never approve a different revision.
export async function approveCareerVersion(version: CareerContentVersion, action: 'approve' | 'approve-english-guide', userId?: string) {
  const { collectionName, recordId } = version;
  let target = version;
  if (version.status === 'draft') {
    target = await careerContentVersionsApi.action(collectionName, recordId, version, 'submit', userId);
    if (target.lockVersion !== version.lockVersion + 1) throw new Error('The draft changed. Check the latest version.');
  }
  if (target.status !== 'inReview' || target.id !== version.id || target.revision !== version.revision ||
      target.recordId !== recordId || target.collectionName !== collectionName) {
    throw new Error('The draft changed. Check the latest version.');
  }
  await careerContentVersionsApi.action(collectionName, recordId, target, action, userId);
}

export type ApprovalIssue = { recordId: string; title: string; reason: string };

// Never silently substitute a newer draft for the version selected in the table.
async function approveSelected(collection: CareerCollection, selected: Revision, uid: string, signal: AbortSignal, directApproval: boolean) {
  const { recordId, versionId, revision, updatedAt, status } = selected;
  const history = async () => (await careerContentVersionsApi.history(collection, recordId)).active;
  const current = await history();
  if (!current || current.collectionName !== collection || current.recordId !== recordId ||
      current.id !== versionId || current.revision !== revision || current.status !== status ||
      !updatedAt || current.updatedAt !== updatedAt) return 'Version changed. Check the latest version.';
  if (isEnglishCatalogueGuideCandidate(current)) return 'Review the English guide separately.';
  if (!directApproval) for (const id of linkedSourceIds(current.content)) {
    if (signal.aborted) return;
    if (!isPublished(await readSource(id))) return 'Review the linked source first.';
  }
  if (signal.aborted) return;
  let reason = 'Could not verify approval. Check the version.';
  try {
    await approveCareerVersion(current, 'approve', uid);
  } catch {
    // A response may have been lost after the server committed the change.
    reason = 'Check the version and try again.';
  }
  const saved = await history();
  if (saved?.id !== versionId || saved.recordId !== recordId || saved.collectionName !== collection ||
      saved.revision !== revision || saved.status !== 'approved' || saved.approvedBy !== uid ||
      saved.lockVersion !== current.lockVersion + (status === 'draft' ? 2 : 1)) return reason;
}

async function publishEnglish(row: Revision, uid: string, signal: AbortSignal) {
  const { recordId, versionId, revision, updatedAt } = row;
  const history = () => careerContentVersionsApi.history('dream_careers', recordId);
  const { active } = await history();
  if (!active || row.status !== 'approved' || !updatedAt || active.updatedAt !== updatedAt ||
      active.id !== versionId || active.revision !== revision || active.recordId !== recordId ||
      active.status !== 'approved' || !active.approvedBy) return 'Approval changed. Check the latest version.';
  if (!isEnglishGuideRelease(active)) return 'Review this version in the full editor.';
  if (signal.aborted) return;
  const snapshot = await getReviewSnapshot({ collection: 'dream_careers', recordId, versionId, scope: 'english-guide' });
  if (snapshot.status !== 'approved' || snapshot.lockVersion !== active.lockVersion ||
      snapshot.versionId !== versionId) return 'Review changed. Reload the version.';
  if (!snapshot.coverage.complete || snapshot.coverage.blockers.length) {
    return snapshot.coverage.blockers[0] || 'Complete the publication checks.';
  }
  if (signal.aborted) return;
  try {
    await careerContentVersionsApi.action('dream_careers', recordId, active, 'promote-english-guide', uid);
  } catch {
    // A response can be lost after promotion. Read back without repeating the write.
  }
  const { live } = await history();
  if (live?.id !== versionId || live.status !== 'live' || live.recordId !== recordId ||
      live.collectionName !== 'dream_careers' || live.revision !== revision || live.promotedBy !== uid ||
      live.approvedBy !== active.approvedBy || live.lockVersion !== active.lockVersion + 1) {
    return 'Publication unconfirmed. Check the live version and sources.';
  }
}

type ProvisionalResult = {
  collection: CareerCollection;
  recordId: string;
  versionId: string;
  status: 'live';
  lockVersion: number;
  provisional: true;
};

// The one-time release has its own signed approval and frozen batch checks on the server.
// It never records source checks, changes existing approvals or retries a write.
async function publishProvisional(collection: CareerCollection, row: Revision, uid: string, signal: AbortSignal) {
  const { recordId, versionId, revision, updatedAt } = row;
  const history = () => careerContentVersionsApi.history(collection, recordId, { expectedUserId: uid });
  const { active } = await history();
  if (signal.aborted) return;
  if (!active || !uid || !updatedAt || row.status !== 'approved' || active.status !== 'approved' ||
      active.id !== versionId || active.recordId !== recordId || active.collectionName !== collection ||
      active.revision !== revision || active.updatedAt !== updatedAt || !active.approvedBy?.trim() ||
      !active.approvedAt || !Number.isFinite(Date.parse(active.approvedAt)) ||
      !Number.isSafeInteger(active.lockVersion) || active.lockVersion < 1) {
    return 'Approval changed. Check the latest version.';
  }
  const nextLock = active.lockVersion + 1;
  let invalidResponse = false;
  try {
    const result = await xtaraApi.post<ProvisionalResult>('/admin/content/approved-english-release',
      { batchId: 'english-20270101', collection, recordId, versionId, lockVersion: active.lockVersion },
      { expectedUserId: uid });
    invalidResponse = result?.collection !== collection || result?.recordId !== recordId ||
      result?.versionId !== versionId || result?.status !== 'live' || result?.provisional !== true ||
      result?.lockVersion !== nextLock;
  } catch {
    // A lost response can still correspond to a committed release. Check the saved record.
  }
  const { live } = await history();
  const control = live?.content?.versionControl as { provisionalEnglish?: boolean; liveVersionId?: string } | undefined;
  if (invalidResponse || live?.status !== 'live' || live.id !== versionId || live.collectionName !== collection ||
      live.recordId !== recordId || live.revision !== revision || live.promotedBy !== uid ||
      live.approvedBy !== active.approvedBy || live.approvedAt !== active.approvedAt || live.lockVersion !== nextLock ||
      control?.provisionalEnglish !== true || control.liveVersionId !== versionId) {
    return 'Provisional publication unconfirmed. Check the live version and batch eligibility.';
  }
}

export async function processSelection(collection: CareerCollection, selected: Revision[], uid: string,
  signal: AbortSignal, progress: (completed: number) => void, publish: boolean | 'provisional' = false, directApproval = false) {
  if (publish === true && collection !== 'dream_careers') throw new Error('English publication requires dream careers.');
  let cursor = 0;
  let completed = 0;
  const issues: ApprovalIssue[] = [];
  async function worker() {
    while (!signal.aborted && cursor < selected.length) {
      const row = selected[cursor++];
      const reason = await (publish === 'provisional' ? publishProvisional(collection, row, uid, signal)
        : publish ? publishEnglish(row, uid, signal) : approveSelected(collection, row, uid, signal, directApproval))
        .catch(() => 'Could not verify the version. Try again.');
      if (signal.aborted) return;
      if (reason) issues.push({ recordId: row.recordId, title: row.title, reason });
      progress(++completed);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, selected.length) }, worker));
  return issues;
}
