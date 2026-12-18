import { xtaraApi } from '@/lib/api/client';

export type CareerCollection = 'dream_careers' | 'future_directions';
export type RequestItem = {
  collection: CareerCollection;
  recordId: string;
  title: string;
  requestId: string;
  versionId: string;
  requirements: string[];
  state: 'queued' | 'processing' | 'saving' | 'blocked' | 'inReview';
  tool?: string;
  reason?: string;
};

export const endpoint = '/admin/career-refinement';
export const stateLabels = {
  queued: 'Awaiting processing', processing: 'In progress', saving: 'Saving', blocked: 'Needs attention', inReview: 'In review',
};
export async function requests(signal?: AbortSignal) {
  const result = await xtaraApi.get<{ items: RequestItem[] }>(endpoint, { signal, cache: 'no-store' });
  if (!Array.isArray(result.items) || result.items.some(row => !row.versionId || !row.requestId ||
    !Array.isArray(row.requirements) || !Object.hasOwn(stateLabels, row.state))) {
    throw new Error('Unable to verify the refinement queue.');
  }
  return result.items;
}
