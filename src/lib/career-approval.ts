import { careerContentVersionsApi, isEnglishCatalogueGuideCandidate, type CareerContentVersion } from './career-content-versions';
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
async function approveSelected(collection: CareerCollection, selected: Revision, uid: string, signal: AbortSignal) {
  const { recordId, versionId, revision, updatedAt, status } = selected;
  const history = async () => (await careerContentVersionsApi.history(collection, recordId)).active;
  const current = await history();
  if (!current || current.collectionName !== collection || current.recordId !== recordId ||
      current.id !== versionId || current.revision !== revision || current.status !== status ||
      !updatedAt || current.updatedAt !== updatedAt) return 'Version changed. Check the latest version.';
  if (isEnglishCatalogueGuideCandidate(current)) return 'Review the English guide separately.';
  for (const id of linkedSourceIds(current.content)) {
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

export async function approveSelection(collection: CareerCollection, selected: Revision[], uid: string,
  signal: AbortSignal, progress: (completed: number) => void) {
  let cursor = 0;
  let completed = 0;
  const issues: ApprovalIssue[] = [];
  async function worker() {
    while (!signal.aborted && cursor < selected.length) {
      const row = selected[cursor++];
      const reason = await approveSelected(collection, row, uid, signal)
        .catch(() => 'Could not verify the version. Try again.');
      if (signal.aborted) return;
      if (reason) issues.push({ recordId: row.recordId, title: row.title, reason });
      progress(++completed);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, selected.length) }, worker));
  return issues;
}
