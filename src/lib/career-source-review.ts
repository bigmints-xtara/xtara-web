import { useEffect, useState } from 'react';
import type { CuratedCareerSource as Source } from '@/types/curated-career';
import { careerSourcesConfig } from '@/lib/admin/configs/careerSourcesConfig';
import { adminContentApprovalApi } from '@/lib/admin-content-approval';
import { AdminService } from '@/lib/services/adminService';

type References = {
  sourceIds?: string[];
  provenance?: { sourceIds?: string[] };
  regulation?: { authoritySourceIds?: string[] };
};

export function linkedSourceIds(content: References | null) {
  return [...new Set([
    ...(content?.provenance?.sourceIds ?? []),
    ...(content?.sourceIds ?? []),
    ...(content?.regulation?.authoritySourceIds ?? []),
  ])];
}

export function sourceName(source?: Source | null) {
  return source?.label && source.label !== source.id ? source.label : source?.organization || 'Linked source';
}

export function isPublished(source?: Source | null) {
  return source?.status === 'published' && source.published === true;
}

export function isReviewed(source: Source) {
  return source.status === 'inReview' && !!source.review?.reviewedAt && !!source.review.reviewedBy;
}

export function canReviewSource(source: Source) {
  return (source.status === 'draft' || source.status === 'inReview') && !source.published &&
    !!source.label.trim() && !!source.organization.trim() && /^https?:\/\//i.test(source.url) &&
    Number.isFinite(Date.parse(source.lastVerifiedAt || '')) &&
    (isReviewed(source) || (!source.review?.reviewedBy && !source.review?.reviewedAt));
}



export async function readSource(id: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return null;
  const source = await new AdminService(careerSourcesConfig).getById(id, { cache: 'no-store' });
  return source?.id === id && !('deletedAt' in source && source.deletedAt) ? source : null;
}

export function useLinkedSources(identity: string, ids: string[], previous: string[]) {
  const [attempt, retry] = useState(0);
  const keys = JSON.stringify([...new Set([...ids, ...previous])]);
  const key = JSON.stringify([identity, keys, attempt]);
  const [state, setState] = useState<{ key: string; rows: Map<string, Source | null> }>();
  useEffect(() => {
    const requested: string[] = JSON.parse(keys);
    if (!requested.length) return;
    let cancelled = false;
    void Promise.all(requested.map(async id => [id, await readSource(id).catch(() => null)] as const))
      .then(entries => { if (!cancelled) setState({ key, rows: new Map(entries) }); });
    return () => { cancelled = true; };
  }, [key, keys]);

  const rows = state?.key === key ? state.rows : undefined;
  const refresh = () => retry(n => n + 1);
  const update = (source: Source) => setState(old => old?.key === key
    ? { key, rows: new Map(old.rows).set(source.id, source) } : old);
  return { rows, refresh, update, blocked: ids.some(id => !isPublished(rows?.get(id))) };
}

export function sameSourceContent(a: Source, b: Source, version = a.version) {
  return a.id === b.id && version === b.version && a.url === b.url && a.label === b.label &&
    a.organization === b.organization && a.lastVerifiedAt === b.lastVerifiedAt && a.review?.notes === b.review?.notes;
}

function sameReview(a: Source, b: Source) {
  return a.review?.reviewedBy === b.review?.reviewedBy && a.review?.reviewedAt === b.review?.reviewedAt;
}

// One explicit decision in the UI. Each server operation still records its own audit entry.
export async function approveAndPublishSource(shown: Source) {
  const current = await readSource(shown.id);
  if (!current || !sameSourceContent(shown, current) || !sameReview(shown, current) ||
      current.status !== shown.status || !canReviewSource(current)) {
    throw new Error('Source changed');
  }
  let reviewed = current;
  if (!isReviewed(current)) {
    const result = await adminContentApprovalApi.approve('career_sources', [current.id]);
    const receipt = result.approved[0];
    if (result.failed.length || result.approved.length !== 1 || receipt.id !== current.id) throw new Error('Approval failed');
    const saved = await readSource(current.id);
    if (!saved || !sameSourceContent(current, saved) || !isReviewed(saved) ||
        saved.review.reviewedBy !== receipt.reviewedBy || saved.review.reviewedAt !== receipt.reviewedAt) {
      throw new Error('Approval could not be verified');
    }
    reviewed = saved;
  }
  return publishReviewedSource(reviewed);
}

export async function publishReviewedSource(reviewed: Source) {
  if (!isReviewed(reviewed)) throw new Error('Review required');
  await new AdminService(careerSourcesConfig).publish(reviewed.id);
  const live = await readSource(reviewed.id);
  // The publication endpoint advances the source version by one.
  if (!live || !sameSourceContent(reviewed, live, reviewed.version + 1) || !sameReview(reviewed, live) || !isPublished(live)) {
    throw new Error('Could not verify the published source. Refresh before continuing.');
  }
  return live;
}
