import { xtaraApi } from '@/lib/api/client';
import { getFirebaseAuth } from '@/lib/firebase-client';
import { expand, submitPrepared } from './career-submission.mjs';

export type LocalProposal = {
  format: 'xtara-career-1';
  id: string;
  kind: 'direction' | 'guide';
  revision: number;
  sources: unknown[];
};

export async function readLocalProposal(file: File): Promise<LocalProposal> {
  if (file.size > 2_000_000) throw new Error('Select a single career proposal under 2 MB.');
  const packet = JSON.parse(await file.text());
  if (packet?.format !== 'xtara-career-1' || !['direction', 'guide'].includes(packet.kind) ||
      typeof packet.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(packet.id) ||
      !Number.isSafeInteger(packet.revision) || !Array.isArray(packet.sources) || !packet.changes) {
    throw new Error('Choose a proposal from the local Xtara refinement harness.');
  }
  return packet;
}

export async function sendLocalProposal(packet: LocalProposal) {
  const actor = getFirebaseAuth().currentUser?.uid;
  if (!actor) throw new Error('Sign in to Admin before submitting a revision.');
  const init = { expectedUserId: actor, cache: 'no-store' as const, redirect: 'error' as const };
  const call = async (path: string, method = 'GET', body?: unknown) => {
    if (method === 'POST') return xtaraApi.post(path, body, init);
    if (method === 'PATCH') return xtaraApi.patch(path, body, init);
    try { return await xtaraApi.get(path, init); }
    catch (error) {
      if (path.startsWith('/admin/content/career_sources/') && error instanceof Error &&
        'status' in error && error.status === 404 && error.message === 'Not found') return null;
      throw error;
    }
  };
  const journal = {
    read: (key: string) => JSON.parse(sessionStorage.getItem('career:' + key) || 'null'),
    save: (key: string, receipt: object) => sessionStorage.setItem('career:' + key, JSON.stringify(receipt)),
  };
  const result = await submitPrepared({ kind: packet.kind, id: packet.id }, {
    actor, call, journal, prepare: (base: unknown) => expand(packet, base),
  });
  if (result.state === 'pending') throw new Error('This record already has a revision. Open it below to continue.');
  if (result.state !== 'inReview') throw new Error('The live item already has content. No revision was created.');
  return result.versionId as string;
}
