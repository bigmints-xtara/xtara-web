'use client';

import type { CuratedCareerSource } from '@/types/curated-career';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ConfidenceScore, useConfidence, visibilityLabel } from './CareerConfidence';
import { AlertDialog } from 'radix-ui';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, FileDiff, Eye, FilePenLine, GitBranch, Loader2, RotateCcw, Rocket, Send, ShieldCheck } from 'lucide-react';

import LinkedSourceReview from './LinkedSourceReview';
import { linkedSourceIds, publishReviewedSource, sameSourceContent, useLinkedSources } from '@/lib/career-source-review';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { saveGuideSourceChecks } from '@/lib/guide-source-checks';
import { approveCareerVersion } from '@/lib/career-approval';
import { canPublishContent, resolveAdminRole } from '@/lib/admin-access';
import { adminContentApprovalApi } from '@/lib/admin-content-approval';
import {
  careerContentVersionsApi,
  isEnglishGuideRelease,
  type CareerContentVersion,
  type CareerContentVersionHistory,
  type CareerVersionAction,
} from '@/lib/career-content-versions';
import { AdminService } from '@/lib/services/adminService';
import type { AdminEntity } from '@/types/admin';
import { GuidanceLanguage, languages, locales, summaryState, type GuidanceRecord, type Locale } from '@/lib/guidance-languages';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { getAdminContentDefinition } from './adminContentRegistry';
import CareerRevisionChanges from './CareerRevisionChanges';
import RequestRefinement from './RequestRefinement';
import CareerReviewEvidencePanel from './CareerReviewEvidencePanel';
import { publicationSummary } from '@/lib/career-publication-summary';
import { getReviewSnapshot, type ReviewSnapshot } from '@/lib/career-review-evidence';

export default function AdminContentEditorPage({ contentType, recordId }: { contentType: string; recordId: string }) {
  const router = useRouter();
  const { user, userProfile } = useAuth();
  const definition = getAdminContentDefinition(contentType);
  const [entity, setEntity] = useState<AdminEntity | null>(null);
  const [persistedId, setPersistedId] = useState<string | null>(recordId === 'new' ? null : recordId);
  const [loading, setLoading] = useState(recordId !== 'new');
  const [error, setError] = useState('');
  const language = useState<Locale>('en');
  const [locale, setLocale] = language;
  const [activeTab, setActiveTab] = useState<'edit' | 'preview' | 'versions' | 'evidence' | 'changes'>(
    recordId !== 'new' && ['dream-careers', 'future-directions'].includes(contentType) ? 'preview' : 'edit',
  );
  const [savingDraft, setSavingDraft] = useState(false);
  const [unsaved, setUnsaved] = useState<AdminEntity | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [approving, setApproving] = useState(false);
const [confirmation, setConfirmation] = useState<{ message: string; resolve: (accepted: boolean) => void } | null>(null);
const confirmationRef = useRef<typeof confirmation>(null);
const confirmationInvoker = useRef<HTMLElement | null>(null);
const requestConfirmation = (message: string) => new Promise<boolean>((resolve) => {
  confirmationRef.current?.resolve(false);
  confirmationInvoker.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const pending = { message, resolve };
  confirmationRef.current = pending;
  setConfirmation(pending);
});
const settleConfirmation = (accepted: boolean) => {
  confirmationRef.current?.resolve(accepted);
  confirmationRef.current = null;
  setConfirmation(null);
};
useEffect(() => {
  setConfirmation(null);
  return () => {
    confirmationRef.current?.resolve(false);
    confirmationRef.current = null;
  };
}, [recordId, contentType]);
const [versionAction, setVersionAction] = useState<string | null>(null);
  const [versionHistory, setVersionHistory] = useState<CareerContentVersionHistory | null>(null);
  const [checkedDraftLock, setCheckedDraftLock] = useState(0);
  const currentVersion = useRef<CareerContentVersion | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState('');
  const [liveEntity, setLiveEntity] = useState<AdminEntity | null>(null);
  const [previewVersion, setPreviewVersion] = useState<CareerContentVersion | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const service = useMemo(
    () => definition ? new AdminService(definition.config) : null,
    [definition],
  );
  const versionedCollection = definition && ['dream_careers', 'future_directions', 'assessment_definitions'].includes(definition.config.collectionName)
    ? definition.config.collectionName
    : null;

  useEffect(() => {
    if (!definition || !service || recordId === 'new') return;

    let cancelled = false;
    service.getById(recordId)
      .then((loaded) => {
        if (cancelled) return;
        if (!currentVersion.current) setEntity(loaded);
        if (contentType === 'career-sources') setActiveTab('preview');
        setLiveEntity(loaded);
        setPersistedId(loaded?.id || recordId);
        if (!loaded) setError(`${definition.config.entityName} not found.`);
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : `Unable to load this ${definition.config.entityName.toLowerCase()}.`);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [definition, recordId, service, contentType]);

  const loadVersions = async (afterAction = false) => {
    if (!versionedCollection || !persistedId) return null;
    setVersionsLoading(true);
    setVersionsError('');
    try {
      const history = await careerContentVersionsApi.history(versionedCollection, persistedId);
      currentVersion.current = history.active;
      setVersionHistory(history);
      if (history.active) {
        setEntity(definition!.config.fromFirestore(history.active.content, persistedId));
        if (versionedCollection !== 'assessment_definitions') {
          setActiveTab(afterAction && history.active.status === 'draft' ? 'edit' : 'preview');
        }
      }
      return history;
    } catch (caught) {
      setVersionsError(caught instanceof Error ? caught.message : 'Unable to load version history.');
      return null;
    } finally {
      setVersionsLoading(false);
    }
  };

  useEffect(() => {
    if (!versionedCollection || !persistedId) return;
    void loadVersions();
    // The stable route identity is the version-history boundary. The helper is
    // intentionally not a dependency because it closes over view state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versionedCollection, persistedId]);

  const careerRecord = versionedCollection === 'dream_careers' || versionedCollection === 'future_directions';
  const activeVersion = versionHistory?.active || null;
  const confidence = useConfidence(versionedCollection === 'dream_careers' && persistedId ? user?.uid : undefined,
    JSON.stringify([persistedId, versionHistory?.live?.id, activeVersion?.lockVersion]));
  const score = confidence.data?.rows.find(row => row.id === persistedId);
  const approvedCareer = versionedCollection === 'dream_careers' && activeVersion?.status === 'approved' ? activeVersion : null;
  const [publication, setPublication] = useState<{ version: CareerContentVersion; tasks: string[] | null }>();
  const [retryCheck, setRetryCheck] = useState(0);
  useEffect(() => {
    if (!approvedCareer) return;
    let cancelled = false;
    const { id: versionId, collectionName: collection, recordId } = approvedCareer;
    void getReviewSnapshot({ versionId, collection, recordId, ...(isEnglishGuideRelease(approvedCareer) ? { scope: 'english-guide' } : {}) })
      .then(snapshot => {
        if (snapshot.status !== 'approved' || snapshot.lockVersion !== approvedCareer.lockVersion) throw new Error('Version changed');
        if (!cancelled) setPublication({ version: approvedCareer, tasks: publicationSummary(snapshot) });
      })
      .catch(() => { if (!cancelled) setPublication({ version: approvedCareer, tasks: null }); });
    return () => { cancelled = true; };
  }, [approvedCareer, retryCheck]);
  const tasks = approvedCareer && publication?.version === approvedCareer ? publication.tasks : undefined;
  const publicationBlocked = Boolean(approvedCareer && tasks?.length !== 0);
  const sourceIds = careerRecord && versionHistory ? linkedSourceIds((activeVersion?.content ?? liveEntity) as GuidanceRecord | null) : [];
  const previousIds = careerRecord && activeVersion && versionHistory?.live ? linkedSourceIds(versionHistory.live.content) : [];
  const sourceKey = JSON.stringify([contentType, persistedId, activeVersion?.id, activeVersion?.lockVersion, sourceIds]);
  const sources = useLinkedSources(sourceKey, sourceIds, previousIds);

  if (!definition || !service) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center">
        <div><h1 className="font-semibold">Unknown content type</h1><Button asChild className="mt-4" variant="outline"><Link href="/admin">Back to admin</Link></Button></div>
      </div>
    );
  }

  const listHref = `/admin/${definition.slug}`;

  const status = entity ? definition.config.getStatus(entity) : 'draft';
  const role = resolveAdminRole(userProfile);
  const mayApprove = canPublishContent(role);
  const directApproval = careerRecord && role === 'super_admin';
  const editorialApproval = directApproval && !isEnglishGuideRelease(activeVersion) &&
    (activeVersion?.status === 'draft' || activeVersion?.status === 'inReview');
  const decisionAllowed = mayApprove && (editorialApproval || (!sources.blocked && !publicationBlocked));
  const versionManaged = Boolean(
    versionedCollection
    && persistedId
    && (versionedCollection === 'assessment_definitions' || (liveEntity && definition.config.getStatus(liveEntity) === 'published') || versionHistory?.versions.length),
  );
  const historical = previewVersion && previewVersion.id !== activeVersion?.id ? previewVersion : null;
  const locked = careerRecord && !!activeVersion && activeVersion.status !== 'draft';
  const canEdit = !careerRecord || !persistedId || Boolean(versionHistory && !versionsError && !versionsLoading &&
    (activeVersion ? activeVersion.status === 'draft' : !versionManaged));
  const view = activeTab === 'edit' && !canEdit ? 'preview'
    : activeTab === 'changes' && !locked ? 'preview' : activeTab;
  const displayedVersion = historical || activeVersion;
  const displayedStatus = displayedVersion?.status || status;
  const selectTab = (tab: typeof activeTab) => {
    setPreviewVersion(null);
    setActiveTab(tab);
  };
  const source = contentType === 'career-sources' ? entity as CuratedCareerSource | null : null;
  const sameSource = (row: CuratedCareerSource | null) => source && row && sameSourceContent(source, row);
  const sourceApproved = source?.review?.reviewedBy && source.review.reviewedAt;
  const selectedPreviewEntity = historical
    ? definition.config.fromFirestore(historical.content, historical.recordId)
    : unsaved ?? entity;
  const guidance = careerRecord ? selectedPreviewEntity as GuidanceRecord | null : null;
  const title = guidance?.translations?.[locale]?.title || (selectedPreviewEntity ? definition.config.getTitle(selectedPreviewEntity) : `New ${definition.config.entityName}`);
  const saveRecord = async (data: Partial<AdminEntity>) => {
    setError('');
    if (!persistedId) {
      const createdId = await service.create(data);
      const created = await service.getById(createdId);
      if (!created) throw new Error(`The ${definition.config.entityName.toLowerCase()} was created but could not be read back.`);
      setEntity(created);
      if (contentType === 'career-sources') setActiveTab('preview');
      setPersistedId(createdId);
      setSavedAt(new Date());
      router.replace(`${listHref}/${encodeURIComponent(createdId)}`);
      return;
    }

    if (versionManaged && versionedCollection) {
      let draft = activeVersion;
      if (!draft) draft = await careerContentVersionsApi.createDraft(versionedCollection, persistedId);
      if (draft.status !== 'draft') throw new Error(`Version ${draft.revision} is ${versionLabel(draft.status)}. Return it to draft before editing.`);
      const saved = await careerContentVersionsApi.saveDraft(
        versionedCollection,
        persistedId,
        draft,
        { ...draft.content, ...data, id: persistedId },
      );
      currentVersion.current = saved;
      setUnsaved(null);
      setEntity(definition.config.fromFirestore(saved.content, persistedId));
      setPreviewVersion(null);
      setVersionHistory((history) => replaceVersion(history, saved));
      setSavedAt(new Date());
      setActionMessage(`Version ${saved.revision} saved. The live item is unchanged.`);
      return;
    }

    await service.update(persistedId, data);
    const updated = await service.getById(persistedId);
    if (!updated) throw new Error(`The ${definition.config.entityName.toLowerCase()} was saved but could not be read back.`);
    setUnsaved(null);
    setEntity(updated);
    if (source) setActiveTab('preview');
    setSavedAt(new Date());
  };

  const save = async (data: Partial<AdminEntity>) => {
    if (!careerRecord) return saveRecord(data);
    setSavingDraft(true);
    try {
      await saveRecord(data);
    } finally {
      setSavingDraft(false);
    }
  };

  const saveSourceChecks = async (ids: string[]) => {
    if (!user?.uid || !mayApprove || !activeVersion || activeVersion.status !== 'draft' || unsaved ||
      versionAction || savingDraft || versionsLoading || versionsError || historical || !definition || !persistedId) {
      throw new Error('Open the latest saved draft as an Admin to check sources.');
    }
    setSavingDraft(true);
    setActionMessage('');
    setActionError('');
    try {
      const saved = await saveGuideSourceChecks(activeVersion, ids, user.uid);
      if (currentVersion.current?.id !== saved.id || currentVersion.current.lockVersion !== activeVersion.lockVersion) {
        throw new Error('The version changed. Reload the page to check the latest draft.');
      }
      currentVersion.current = saved;
      setCheckedDraftLock(saved.lockVersion);
      setVersionHistory(history => replaceVersion(history, saved));
      setEntity(definition.config.fromFirestore(saved.content, persistedId));
      setSavedAt(new Date());
      setActionMessage(`Saved and verified ${ids.length} source ${ids.length === 1 ? 'check' : 'checks'} in the draft. The live guide is unchanged.`);
    } finally {
      setSavingDraft(false);
    }
  };
  const runVersionAction = async (action: 'create' | CareerVersionAction) => {
    if (!versionedCollection || !persistedId || unsaved || versionAction || savingDraft || versionsLoading || versionsError || historical) return;
    const approving = action === 'approve' || action === 'approve-english-guide';
    const promoting = action === 'promote' || action === 'promote-english-guide';
    if (approving && !decisionAllowed) return;
    if (promoting && (!mayApprove || sources.blocked || publicationBlocked)) return;
    const confirmations: Partial<Record<typeof action, string>> = {
      approve: 'Approve this version? Your Admin identity will be recorded as the reviewer.',
      promote: 'Promote this approved version to live? Learners will receive it immediately after the persisted write succeeds.',
      'approve-english-guide': 'Approve only the English guide? Your Admin identity will be recorded as the reviewer.',
      'promote-english-guide': 'Publish this English guide? Existing translations will be preserved.',
      'return-to-draft': 'Return this version to draft for more editing?',
    };
    const direct = directApproval && approving;
    if (!direct && confirmations[action] && !await requestConfirmation(confirmations[action]!)) return;
    setVersionAction(action);
    setActionMessage('');
    setActionError('');
    try {
      if (direct && activeVersion) {
        await approveCareerVersion(activeVersion, action, user?.uid);
        const saved = (await loadVersions(true))?.active;
        if (saved?.id !== activeVersion.id || saved.status !== 'approved' ||
            saved.revision !== activeVersion.revision || (user && saved.approvedBy !== user.uid)) {
          setActionError('Could not verify approval. Check the latest version before continuing.');
        } else {
          setActionMessage(`Version ${saved.revision} approved. Learners still see the published version.`);
        }
        return;
      }
      const result = action === 'create'
        ? await careerContentVersionsApi.createDraft(versionedCollection, persistedId)
        : await careerContentVersionsApi.action(versionedCollection, persistedId, activeVersion!, action);
      if (promoting) {
        let canonical: AdminEntity | null;
        try {
          canonical = await service.getById(persistedId);
        } catch {
          throw new Error(PROMOTION_VERIFICATION_ERROR);
        }
        if (!hasPromotedVersionIdentity(canonical, result)) throw new Error(PROMOTION_VERIFICATION_ERROR);
        setVersionHistory((history) => replaceVersion(history, result));
        setLiveEntity(canonical);
        setEntity(canonical);
        setPreviewVersion(null);
        if (careerRecord) setActiveTab('preview');
        setActionMessage(`Version ${result.revision} is live and verified.`);
      } else {
        setVersionHistory((history) => replaceVersion(history, result));
        setEntity(definition.config.fromFirestore(result.content, persistedId));
        if (careerRecord) setActiveTab(result.status === 'draft' ? 'edit' : 'preview');
        setActionMessage(action === 'create'
          ? `Version ${result.revision} is ready to edit. The live item is unchanged.`
          : action === 'submit'
            ? `Version ${result.revision} is ready for review.`
            : approving
              ? `Version ${result.revision} is approved and ready to promote.`
              : `Version ${result.revision} is back in draft.`);
      }
      await loadVersions(true);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Unable to update this version.';
      // A draft may have entered review before approval failed. Resume from the saved state.
      if (direct) await loadVersions();
      if (versionedCollection === 'dream_careers' && /human review evidence incomplete|publication checks are incomplete/i.test(message)) {
        setActiveTab('evidence');
        if (promoting) setRetryCheck(n => n + 1);
        setActionError(promoting ? 'This version is still approved. Complete the publication checks below.' : 'Complete the missing review evidence before approval.');
      } else if (careerRecord && /(?:career|authority) source .*?(?:must be published|does not exist)/i.test(message)) {
        sources.refresh();
        setActionError('A linked source needs review. Check the source before continuing.');
      } else {
        setActionError(careerRecord ? message.replace(/catalogue-source-[a-f0-9]+/gi, 'linked source') : message);
      }
    } finally {
      setVersionAction(null);
    }
  };

  const publishSource = async () => {
    if (!source || !sourceApproved || !persistedId || !mayApprove || approving) return;
    if (!await requestConfirmation('Publish the reviewed source to the career registry?')) return;
    setApproving(true);
    setActionMessage('');
    setActionError('');
    try {
      const matches = (record: typeof source | null) => sameSource(record) && record?.review?.reviewedAt === source.review?.reviewedAt &&
        record?.review?.reviewedBy === source.review?.reviewedBy;
      const before = await service.getById(persistedId) as CuratedCareerSource | null;
      if (!matches(before) || before?.status !== 'inReview') throw new Error('Source changed. Reload and review it again.');
      const published = await publishReviewedSource(before);
      setEntity(published);
      setActionMessage('Source published and verified.');
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Unable to publish this source.');
    } finally { setApproving(false); }
  };

  const approve = async () => {
    if (!persistedId || !definition.config.supportsApproval || !mayApprove || sources.blocked) return;
    if (!directApproval && !await requestConfirmation(`Approve this ${definition.config.entityName}? This records you as the human reviewer.`)) return;
    setApproving(true);
    setActionMessage('');
    setActionError('');
    try {
      if (source) {
        const saved = await service.getById(persistedId) as CuratedCareerSource | null;
        if (!sameSource(saved) || saved?.status !== source.status || saved.review?.reviewedBy) {
          throw new Error('Source changed. Reload and review it again.');
        }
      }
      const result = await adminContentApprovalApi.approve(definition.config.collectionName, [persistedId]);
      if (result.failed.length) {
        const reason = result.failed.map(failure => failure.error).join(' ');
        setActionError(careerRecord && /human review evidence incomplete|publication checks are incomplete/i.test(reason)
          ? 'Check the sources and translations in Review evidence.' : reason);
        return;
      }
      const approved = await service.getById(persistedId);
      if (!approved) throw new Error(`The ${definition.config.entityName.toLowerCase()} was approved but could not be read back.`);
      if (source) {
        const row = approved as CuratedCareerSource;
        if (!sameSource(row) || row.status !== 'inReview' || !row.review?.reviewedBy || !row.review.reviewedAt) {
          throw new Error('Could not verify the reviewed source. Reload before continuing.');
        }
      }
      setEntity(approved);
      setActionMessage('Approved and verified. This record is ready to publish.');
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : `Unable to approve this ${definition.config.entityName.toLowerCase()}.`);
    } finally {
      setApproving(false);
    }
  };

  const versionControls = unsaved ? (
    view === 'preview' && <Button variant="outline" onClick={() => selectTab('edit')}>Resume editing</Button>
  ) : versionManaged && !historical && (
    <div className="flex flex-wrap items-center gap-2 max-sm:[&_svg]:hidden max-sm:[&_button]:px-2">
      {mayApprove && persistedId && !versionsLoading && !versionsError && versionHistory && !versionAction &&
        !savingDraft && (versionedCollection === 'dream_careers' || versionedCollection === 'future_directions') &&
        <RequestRefinement key={versionedCollection + persistedId} collection={versionedCollection} recordId={persistedId}
          title={title} active={activeVersion} userId={user?.uid} onRefresh={() => void loadVersions()} onQueued={() => {
            setActionError('');
            setActionMessage('Added to the refinement queue. Learners still see the published version.');
            void loadVersions();
          }} />}
      {careerRecord && activeVersion?.status === 'inReview' && (view === 'versions' || view === 'evidence') && (
        <Button disabled={!!versionAction || versionsLoading || !!versionsError || savingDraft} onClick={() => void runVersionAction('return-to-draft')} type="button" variant="outline"><RotateCcw />Back to draft</Button>
      )}
      {(!careerRecord || activeVersion?.status !== 'approved' || view === 'versions' || view === 'evidence') && <VersionActions
        directApproval={directApproval}
        careerRecord={careerRecord}
        active={activeVersion}
        busy={versionsLoading || versionsError || savingDraft ? 'blocked' : versionAction}
        mayApprove={decisionAllowed}
        onAction={runVersionAction}
      />}
    </div>
  );

  return (
    <GuidanceLanguage.Provider value={language}>
    <div className="flex h-full min-h-0 flex-col bg-muted/20">
      <AlertDialog.Root open={Boolean(confirmation)} onOpenChange={(open) => { if (!open) settleConfirmation(false); }}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <AlertDialog.Content onCloseAutoFocus={(event) => { event.preventDefault(); confirmationInvoker.current?.focus(); }} className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-6 shadow-lg">
            <AlertDialog.Title className="text-lg font-semibold">Confirm content action</AlertDialog.Title>
            <AlertDialog.Description className="mt-3 text-sm text-muted-foreground">{confirmation?.message}</AlertDialog.Description>
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Cancel asChild><Button type="button" variant="outline" onClick={() => settleConfirmation(false)}>Cancel</Button></AlertDialog.Cancel>
              <AlertDialog.Action asChild><Button type="button" onClick={() => settleConfirmation(true)}>Confirm action</Button></AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <div className={cn("shrink-0 border-b bg-background px-4 pt-4 sm:px-6", careerRecord && "max-h-[48dvh] overflow-y-auto pt-2")}>
        <div className="flex flex-wrap items-center gap-x-1">
          <Button asChild className="-ml-2" size="sm" variant="ghost">
            <Link href={listHref}><ArrowLeft /><span className={careerRecord ? 'sr-only sm:not-sr-only' : undefined}>Back to {careerRecord ? (contentType === 'future-directions' ? 'Career directions' : 'Dream careers') : definition.config.entityNamePlural}</span></Link>
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3 pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className={cn("text-xl font-semibold tracking-tight", careerRecord ? "[overflow-wrap:anywhere]" : "truncate")}>{title || `Untitled ${definition.config.entityName}`}</h1>
              <Badge variant="secondary">{versionedCollection === 'dream_careers' && !displayedVersion && displayedStatus === 'published'
                ? visibilityLabel(score, !!confidence.data || confidence.failed) : versionLabel(displayedStatus)}</Badge>
            </div>
            {!historical && <p className="mt-1 break-all text-sm text-muted-foreground/80">
              {guidance ? `Version ${displayedVersion?.revision ?? versionHistory?.live?.revision ?? guidance.version}`
                : source ? source.organization : persistedId ? `Record ${persistedId}` : 'Create and save this record before previewing it.'}
              {score && !historical && <> · {activeVersion && visibilityLabel(score, true, true)+' '}<ConfidenceScore row={score}/></>}
              {confidence.failed && <Button variant="link" size="sm" onClick={confidence.retry}>Retry scores</Button>}
              {!careerRecord && displayedVersion ? ` · Revision ${displayedVersion.revision}` : ''}
              {unsaved && !historical ? ' · Unsaved changes' : ''}
              {savedAt && !unsaved ? ` · Saved ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>}
          </div>
          {source && activeTab !== 'preview' ? null : source && sourceApproved && status === 'inReview' ? (
            <Button disabled={approving || !mayApprove} onClick={publishSource} type="button"><Rocket />Publish source</Button>
          ) : careerRecord && persistedId && (!versionHistory || versionsError || historical) ? null : versionManaged || unsaved ? (
            !locked && versionControls
          ) : definition.config.supportsApproval && persistedId && status !== 'published' ? (
            <Button disabled={approving || !mayApprove || sources.blocked || !!unsaved || savingDraft} onClick={approve} type="button"><ShieldCheck />{approving ? 'Approving…' : 'Approve'}</Button>
          ) : null}
        </div>
        {!!sourceIds.length && !historical && !unsaved && !versionsError && !loading && (
          <LinkedSourceReview key={sourceKey} ids={sourceIds} sources={sources}
            mayApprove={mayApprove && !versionsLoading && !versionAction && !approving}
            onChange={() => setActionError('')} />
        )}
          {approvedCareer && !historical && publicationBlocked && (view === 'versions' || view === 'evidence') && (
            <div className="mb-2 text-sm text-muted-foreground" role="status">
              {tasks === undefined ? 'Checking publication requirements…' : tasks === null ? <>
                Couldn’t verify publication requirements. <Button size="sm" variant="link" onClick={() => void loadVersions()}>Retry</Button>
              </> : view !== 'evidence' && <><span className="font-medium text-foreground">Before publishing</span> · {tasks.join(' ')}</>}
            </div>
          )}
        {historical ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm" role="status">
            Viewing revision {historical.revision} in read-only mode.
            <Button type="button" size="sm" variant="outline" onClick={() => selectTab('preview')}>
              {activeVersion ? `Return to revision ${activeVersion.revision}` : 'Return to current record'}
            </Button>
          </div>
        ) : null}
        {careerRecord && versionsError && view !== 'versions' && view !== 'evidence' && (
          <div role="alert" className="flex flex-wrap items-center gap-2 py-2 text-sm">{versionsError}
            <Button size="sm" variant="outline" onClick={() => void loadVersions()}>Retry versions</Button>
          </div>
        )}
        {actionMessage && !unsaved && !historical ? <div className="mb-3 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"><CheckCircle2 className="size-4" />{actionMessage}</div> : null}
        {actionError ? <div className="mb-3 rounded-md border border-destructive bg-destructive/5 px-3 py-2 text-sm text-foreground [overflow-wrap:anywhere]" role="alert">{actionError}</div> : null}
        <div aria-label="Content editor views" className={cn("flex flex-wrap gap-1", careerRecord && "max-sm:justify-between max-sm:gap-0 [&_button]:px-0.5 [&_svg]:hidden sm:[&_button]:px-3 sm:[&_svg]:block")} role="tablist">
          {canEdit && <TabButton active={view === 'edit'} disabled={savingDraft} icon={FilePenLine} label="Edit" onClick={() => selectTab('edit')} />}
          <TabButton active={view === 'preview'} disabled={!entity || savingDraft} icon={Eye} label={careerRecord ? "Details" : "Preview"} onClick={() => selectTab('preview')} />
          {locked && <TabButton active={view === 'changes'} icon={FileDiff} label="Changes" onClick={() => selectTab('changes')} />}
          {versionedCollection === 'dream_careers' && persistedId && <TabButton active={view === 'evidence'} disabled={!!unsaved || savingDraft} icon={ShieldCheck} label="Review evidence" compactLabel={careerRecord ? "Evidence" : undefined} onClick={() => selectTab('evidence')} />}
          {versionedCollection && persistedId && (
            <TabButton active={view === 'versions'} disabled={!!unsaved || savingDraft} icon={GitBranch} label="Versions" onClick={() => selectTab('versions')} />
          )}
        </div>
      </div>

      {loading || (careerRecord && persistedId && !versionHistory && versionsLoading) ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading record…</div>
      ) : error && !entity ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center"><div><p className="font-medium">Unable to open record</p><p className="mt-2 text-sm text-muted-foreground">{error}</p><Button asChild className="mt-5" variant="outline"><Link href={listHref}>Back to list</Link></Button></div></div>
      ) : (
        <div className="min-h-0 flex-1">
          {(view === 'edit' || !!unsaved) && canEdit && (
            <div inert={careerRecord && (savingDraft || !!versionAction)} hidden={view !== 'edit'} className="h-full" key={activeVersion ? activeVersion.id + ':' + checkedDraftLock : persistedId || 'new'} role="tabpanel">
              {definition.renderEditor(entity, save, () => router.push(listHref), careerRecord ? setUnsaved : undefined)}
            </div>
          )}
          {view === 'edit' ? null : view === 'changes' && activeVersion ? (
            <div className="h-full overflow-y-auto bg-background" role="tabpanel">
              <CareerRevisionChanges published={versionHistory?.live ?? null} proposed={activeVersion} sources={sources.rows} />
            </div>
          ) : view === 'preview' ? (
            <div key={'preview-' + (displayedVersion?.id || persistedId)} className="h-full overflow-y-auto bg-background" role="tabpanel">
              {guidance && <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-10">
                <label className="text-sm font-medium" htmlFor="record-language">Content language</label>
                <NativeSelect id="record-language" className="w-auto max-w-full" value={locale} onChange={event => setLocale(event.target.value as Locale)}>
                  {locales.map(id => <option key={id} value={id}>{languages[id]}{summaryState(guidance, id) === 'Mapped' ? '' : ' · ' + summaryState(guidance, id)}</option>)}
                </NativeSelect>
              </div>}
              {selectedPreviewEntity ? definition.renderPreview(selectedPreviewEntity) : null}
            </div>
          ) : view === 'evidence' && versionedCollection && persistedId ? (
            versionsLoading ? <p role="status" className="p-5">Loading saved versions…</p> : versionsError ? <div role="alert" className="p-5">{versionsError}<Button onClick={() => { void loadVersions(); }} variant="outline">Retry versions</Button></div> : <CareerReviewEvidencePanel
              sourceChecks={activeVersion ? { active: activeVersion, saving: savingDraft, save: saveSourceChecks } : undefined}
              directApproval={directApproval} userId={user?.uid} collection={versionedCollection} recordId={persistedId} versions={versionHistory?.versions || []} mayRecord={mayApprove} onSnapshotMutation={(snapshot) => setVersionHistory((history) => updateReviewLock(history, snapshot))} />
          ) : (
            <VersionHistoryPanel
              error={versionsError}
              history={versionHistory}
              loading={versionsLoading}
              onPreview={(version) => { setPreviewVersion(version); setActiveTab('preview'); }}
              onRetry={() => { void loadVersions(); }}
            />
          )}
        </div>
      )}
      {locked && !historical && (
        <div className="flex max-h-[30dvh] shrink-0 justify-end overflow-y-auto border-t bg-background px-3 py-3 sm:px-6 max-sm:[&_button]:min-h-11 max-sm:[&_button]:px-2 max-sm:[&_svg]:hidden">
          {versionControls}
        </div>
      )}
    </div>
    </GuidanceLanguage.Provider>
  );
}

const PROMOTION_VERIFICATION_ERROR = 'Promotion completed, but canonical live readback could not verify the promoted version.';

function hasPromotedVersionIdentity(canonical: AdminEntity | null, promoted: CareerContentVersion): boolean {
  if (!canonical || typeof canonical !== 'object') return false;
  const versionControl = (canonical as AdminEntity & { versionControl?: unknown }).versionControl;
  return Boolean(
    versionControl
    && typeof versionControl === 'object'
    && !Array.isArray(versionControl)
    && (versionControl as { liveVersionId?: unknown }).liveVersionId === promoted.id
    && (versionControl as { revision?: unknown }).revision === promoted.revision,
  );
}

function VersionActions({ active, busy, mayApprove, onAction, careerRecord, directApproval }: {
  directApproval: boolean;
  careerRecord: boolean;
  active: CareerContentVersion | null;
  busy: string | null;
  mayApprove: boolean;
  onAction: (action: 'create' | CareerVersionAction) => Promise<void>;
}) {
  if (!active) return <Button disabled={Boolean(busy)} onClick={() => void onAction('create')} type="button"><GitBranch />{busy === 'create' ? 'Creating…' : careerRecord ? 'Edit in draft' : 'Create draft'}</Button>;
  if (active.status === 'draft' && !directApproval) return <Button disabled={Boolean(busy)} onClick={() => void onAction('submit')} type="button"><Send />{busy === 'submit' ? 'Submitting…' : 'Submit for review'}</Button>;
  const englishGuide = isEnglishGuideRelease(active);
  const approveAction = englishGuide ? 'approve-english-guide' : 'approve';
  const promoteAction = englishGuide ? 'promote-english-guide' : 'promote';
  if (active.status === 'inReview' || active.status === 'draft') return (
    <div className="flex flex-wrap gap-2">
      {!careerRecord && active.status === 'inReview' && <Button disabled={Boolean(busy)} onClick={() => void onAction('return-to-draft')} type="button" variant="outline"><RotateCcw />Back to draft</Button>}
      <Button disabled={Boolean(busy) || !mayApprove} onClick={() => void onAction(approveAction)} type="button"><ShieldCheck />{busy === approveAction ? 'Approving…' : englishGuide ? 'Approve English guide' : careerRecord ? 'Approve' : 'Approve version'}</Button>
    </div>
  );
  if (active.status === 'approved') return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={Boolean(busy)} onClick={() => void onAction('return-to-draft')} type="button" variant="outline"><RotateCcw />Back to draft</Button>
      <Button disabled={Boolean(busy) || !mayApprove} onClick={() => void onAction(promoteAction)} type="button"><Rocket />{busy === promoteAction ? 'Promoting…' : englishGuide ? 'Publish English guide' : 'Promote to live'}</Button>
    </div>
  );
  return null;
}

function VersionHistoryPanel({ error, history, loading, onPreview, onRetry }: {
  error: string;
  history: CareerContentVersionHistory | null;
  loading: boolean;
  onPreview: (version: CareerContentVersion) => void;
  onRetry: () => void;
}) {
  if (loading) return <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading versions…</div>;
  if (error) return <div className="flex h-full items-center justify-center p-6 text-center"><div><p className="font-medium">Unable to load versions</p><p className="mt-2 text-sm text-muted-foreground">{error}</p><Button className="mt-4" onClick={onRetry} variant="outline">Retry</Button></div></div>;
  if (!history?.versions.length) return <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">No version history yet. Create a draft from the live item to begin.</div>;
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6" role="tabpanel">
      <div className="mx-auto max-w-3xl space-y-3">
        {history.versions.map((version) => (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-4" key={version.id}>
            <div>
              <div className="flex items-center gap-2"><span className="font-medium">Version {version.revision}</span><Badge variant="secondary">{versionLabel(version.status)}</Badge></div>
              <p className="mt-1 text-sm text-muted-foreground">Updated {new Date(version.updatedAt).toLocaleString()}</p>
            </div>
            <Button onClick={() => onPreview(version)} size="sm" variant="outline"><Eye />Preview</Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function replaceVersion(history: CareerContentVersionHistory | null, version: CareerContentVersion): CareerContentVersionHistory {
  const versions = history?.versions || [];
  const next = [version, ...versions.filter((item) => item.id !== version.id)].sort((left, right) => right.revision - left.revision);
  return { live: next.find((item) => item.status === 'live') || null, active: next.find((item) => ['draft', 'inReview', 'approved'].includes(item.status)) || null, versions: next };
}

function versionLabel(status: string): string {
  return status === 'inReview' ? 'In review' : status.charAt(0).toUpperCase() + status.slice(1);
}

function TabButton({ active, disabled, icon: Icon, label, compactLabel, onClick }: { active: boolean; disabled?: boolean; icon: typeof Eye; label: string; compactLabel?: string; onClick: () => void }) {
  return (
    <button
      aria-selected={active}
      className={cn(
        'relative inline-flex h-10 items-center gap-2 px-3 text-sm font-medium text-muted-foreground transition-colors after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 after:rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45',
        active && 'text-foreground after:bg-primary',
      )}
      disabled={disabled}
      onClick={onClick}
      role="tab"
      type="button"
    >
      <Icon className="size-4" />{compactLabel ? <><span className="sr-only sm:not-sr-only">{label}</span><span aria-hidden className="sm:hidden">{compactLabel}</span></> : label}
    </button>
  );
}

function updateReviewLock(history: CareerContentVersionHistory | null, snapshot: ReviewSnapshot): CareerContentVersionHistory | null {
  if (!history) return history;
  const update = (version: CareerContentVersion) => version.id === snapshot.versionId ? { ...version, lockVersion: snapshot.lockVersion } : version;
  return { ...history, active: history.active ? update(history.active) : null, live: history.live ? update(history.live) : null, versions: history.versions.map(update) };
}
