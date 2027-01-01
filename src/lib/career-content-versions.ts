import { xtaraApi } from '@/lib/api/client';

export type CareerContentVersionStatus = 'draft' | 'inReview' | 'approved' | 'live' | 'superseded' | 'discarded';

export interface CareerContentVersion {
  id: string;
  schemaVersion: 1;
  collectionName: 'dream_careers' | 'future_directions' | 'assessment_definitions';
  recordId: string;
  revision: number;
  lockVersion: number;
  status: CareerContentVersionStatus;
  content: Record<string, unknown>;
  basedOnVersionId: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  submittedAt?: string;
  submittedBy?: string;
  approvedAt?: string;
  approvedBy?: string;
  promotedAt?: string;
  promotedBy?: string;
}

export interface CareerContentVersionHistory {
  live: CareerContentVersion | null;
  active: CareerContentVersion | null;
  versions: CareerContentVersion[];
}
export type CareerVersionAction = 'submit' | 'approve' | 'return-to-draft' | 'promote' | 'approve-english-guide' | 'promote-english-guide';

// Editor revisions keep standard editorial approval. Only an approved
// revision is eligible for the English release and evidence scope.
export function isApprovedEditorGuide(version?: CareerContentVersion | null) {
  if (!version || version.collectionName !== 'dream_careers' || version.status !== 'approved' ||
    !version.approvedBy?.trim() || !version.approvedAt) return false;
  const guide = version.content.studentGuide as {
    careerId?: string; locale?: string; schemaVersion?: number; provenance?: { sourceVersion?: string };
  } | undefined;
  const translated = version.content.studentGuideTranslations;
  return guide?.careerId === version.recordId && guide.locale === 'en' && guide.schemaVersion === 1 &&
    /^editor-[a-f0-9]{7}-[a-f0-9]{64}$/.test(guide.provenance?.sourceVersion ?? '') &&
    (translated === undefined || (translated !== null && typeof translated === 'object' &&
      !Array.isArray(translated) && Object.keys(translated).length === 0));
}

export function isEnglishGuideRelease(version?: CareerContentVersion | null) {
  return isEnglishCatalogueGuideCandidate(version) || isApprovedEditorGuide(version);
}

export function isEnglishCatalogueGuideCandidate(version?: CareerContentVersion | null) {
  const guide = version?.content?.studentGuide as { provenance?: { sourceVersion?: string } } | undefined;
  const translated = version?.content?.studentGuideTranslations;
  return version?.collectionName === 'dream_careers'
    && /^xtara-catalog:[a-f0-9]{40}:[a-f0-9]{64}$/.test(guide?.provenance?.sourceVersion ?? '')
    && (!translated || (typeof translated === 'object' && Object.keys(translated).length === 0));
}

function basePath(contentType: string, recordId: string): string {
  return `/admin/content/${encodeURIComponent(contentType)}/${encodeURIComponent(recordId)}/versions`;
}

export const careerContentVersionsApi = {
  history: (contentType: string, recordId: string, identity?: { expectedUserId: string; onServerDate?: (value: string | null) => void }) =>
    xtaraApi.get<CareerContentVersionHistory>(basePath(contentType, recordId), { cache: 'no-store', ...identity }),
  createDraft: (contentType: string, recordId: string) =>
    xtaraApi.post<CareerContentVersion>(basePath(contentType, recordId)),
  saveDraft: (contentType: string, recordId: string, version: CareerContentVersion, content: Record<string, unknown>, expectedUserId?: string) =>
    xtaraApi.patch<CareerContentVersion>(
      `${basePath(contentType, recordId)}/${encodeURIComponent(version.id)}`,
      { content, lockVersion: version.lockVersion },
      ...(expectedUserId ? [{ expectedUserId }] as const : []),
    ),
  action: (contentType: string, recordId: string, version: CareerContentVersion, action: CareerVersionAction, expectedUserId?: string) =>
    xtaraApi.post<CareerContentVersion>(
      `${basePath(contentType, recordId)}/${encodeURIComponent(version.id)}/${action}`,
      { lockVersion: version.lockVersion },
      { expectedUserId },
    ),
};
