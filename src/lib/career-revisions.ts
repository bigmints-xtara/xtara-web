import { xtaraApi } from '@/lib/api/client';
import type { CareerCollection as Collection } from './career-refinement';

export type Revision = {
  recordId: string;
  versionId: string;
  title: string;
  status: 'draft' | 'inReview' | 'approved';
  revision: number;
  updatedAt: string;
};
export const revisionLabels = { inReview: 'In review', approved: 'Approved', draft: 'Draft' };
const groups = ['inReview', 'approved', 'draft'] as const;

export async function loadRevisions(collection: Collection, signal: AbortSignal) {
  const data = await xtaraApi.get<{ view: string; collection: Collection; items: Revision[] }>(
    '/admin/content/' + collection + '?view=career-revisions', { signal, cache: 'no-store' },
  );
  if (data.view !== 'career-revisions' || data.collection !== collection || !Array.isArray(data.items)
    || data.items.some(item => !groups.includes(item.status) || !item.recordId || !item.versionId)) {
    throw new Error('The API did not return the revision inbox. Check the Admin API version.');
  }
  return data.items.map(item => ({ ...item, collection }));
}
