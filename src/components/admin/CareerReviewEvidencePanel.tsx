'use client';
import { fieldLabel, reviewFields, scopeLabel } from '@/lib/career-review-fields';
import { publicationSummary } from '@/lib/career-publication-summary';
import { GuideSourceChecks, originalAvailable, sourceState, type SourceCheckActions } from './GuideSourceChecks';
import { canCheckGuide } from '@/lib/guide-source-checks';
import OverviewReleaseReview from './OverviewReleaseReview';
import type { CareerProfileSource } from '@/types/dream-career-student-guide';
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { isEnglishGuideRelease, type CareerContentVersion } from '@/lib/career-content-versions';
import { getReviewSnapshot, recordReviewEvidence, revokeReviewEvidence, type ReviewKind, type ReviewScope, type ReviewSnapshot, type ReviewTarget } from '@/lib/career-review-evidence';

const lines = (value: string) => [...new Set(value.split('\n').map((item) => item.trim()).filter(Boolean))];
const emptyScope = (): ReviewScope => ({ grades: [], locales: [], jurisdictions: [] });
export default function CareerReviewEvidencePanel({ directApproval, userId, collection, recordId, versions, mayRecord, onSnapshotMutation, sourceChecks }: {
  sourceChecks?: SourceCheckActions;
  directApproval?: boolean; userId?: string; collection: string; recordId: string; versions: CareerContentVersion[]; mayRecord: boolean; onSnapshotMutation?: (snapshot: ReviewSnapshot) => void;
}) {
  const [versionId, setVersionId] = useState(() => directApproval
    ? versions.find(version => version.status === 'inReview' || version.status === 'draft' || version.status === 'approved')?.id ?? ''
    : '');
  const englishGuide = isEnglishGuideRelease(versions.find(version => version.id === versionId));
  const checks = sourceChecks && sourceChecks.active.id === versionId && sourceChecks.active.recordId === recordId &&
    sourceChecks.active.collectionName === collection && canCheckGuide(sourceChecks.active) ? sourceChecks : undefined;
  return <section className="h-full space-y-5 overflow-y-auto p-4 sm:p-6" role="tabpanel">
    <h2 className="text-lg font-semibold">Publication checks</h2>
    <p className="text-sm text-muted-foreground">Record only what you checked in this version. Approval does not publish changes.</p>
    <label className="block text-sm font-medium">Content version
      <NativeSelect className="mt-2 w-full" disabled={sourceChecks?.saving} value={versionId} onChange={(event) => setVersionId(event.target.value)}>
        <option value="">Choose a version to review</option>
        {versions.map((version) => <option key={version.id} value={version.id}>Version {version.revision} · {version.status === 'inReview' ? 'In review' : version.status[0].toUpperCase() + version.status.slice(1)}</option>)}
      </NativeSelect>
    </label>
    {!versions.length ? <p>No saved versions are available. Create a content draft first.</p> : null}
    {englishGuide ? <p className="text-sm text-muted-foreground">This release publishes the English guide only. Existing translations are preserved.</p> : null}
    {versionId ? <VersionEvidence directApproval={directApproval} key={[userId, versionId, mayRecord, checks?.active.status, checks?.active.status === 'draft' ? checks.active.lockVersion : ''].join(':')}
      checks={checks} signedIn={!!userId} target={{ collection, recordId, versionId, ...(englishGuide ? { scope: 'english-guide' } : {}) }} mayRecord={mayRecord} onSnapshotMutation={onSnapshotMutation} /> : null}
    {collection === 'dream_careers' && userId && <OverviewReleaseReview key={userId + ':' + recordId} careerId={recordId} userId={userId} mayPublish={mayRecord} />}
  </section>;
}
function VersionEvidence({ directApproval, target, mayRecord, onSnapshotMutation, checks, signedIn }: { checks?: SourceCheckActions; signedIn: boolean; directApproval?: boolean; target: ReviewTarget; mayRecord: boolean; onSnapshotMutation?: (snapshot: ReviewSnapshot) => void }) {
  const [now] = useState(() => Date.now());
  const [snapshot, setSnapshot] = useState<ReviewSnapshot | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<ReviewKind>('factual');
  const [scope, setScope] = useState<ReviewScope>(emptyScope);
  const [paths, setPaths] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [claims, setClaims] = useState('');
  const [rationale, setRationale] = useState('');
  const [readSnapshot, setReadSnapshot] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const requests = useRef(new Map<string, string>());
  const { collection, recordId, versionId, scope: releaseScope } = target;
  useEffect(() => {
    let cancelled = false;
    getReviewSnapshot({ collection, recordId, versionId, ...(releaseScope ? { scope: releaseScope } : {}) }).then((next) => { if (!cancelled) setSnapshot(next); })
      .catch((caught) => { if (!cancelled) setLoadError(caught instanceof Error ? caught.message : 'Unable to load review evidence.'); });
    return () => { cancelled = true; };
  }, [collection, recordId, versionId, releaseScope, attempt]); // target identity is the immutable route boundary
  const reload = () => { setSnapshot(null); setSources([]); setPaths([]); setLoadError(''); setError(''); setMessage(''); setReadSnapshot(false); setAttempt((value) => value + 1); };
  const requestKey = (payload: unknown) => {
    const signature = JSON.stringify(payload);
    let key = requests.current.get(signature);
    if (!key) { key = crypto.randomUUID(); requests.current.set(signature, key); }
    return key;
  };
  if (loadError) return <div role="alert">{loadError}<Button onClick={reload} variant="outline">Retry snapshot</Button></div>;
  if (!snapshot) return <p role="status">Loading exact content snapshot…</p>;
  const allowed = snapshot.allowedScopes;
  const fields = reviewFields(snapshot.content, kind);
  const savedFields = [...reviewFields(snapshot.content, 'factual'), ...reviewFields(snapshot.content, 'translation')
    .filter(item => !item.path.startsWith('studentGuide.') && !item.path.startsWith('translations.en.'))];
  const canRecord = snapshot.status === 'inReview' || snapshot.status === 'approved';
  const references = (snapshot.content.studentGuide as { sources?: CareerProfileSource[] } | undefined)?.sources ?? [];
  const names = new Map(references.map(source => [source.id, source.label]));
  const sourceLabel = (id: string) => names.get(id) || 'Unlisted source';
  const record = async () => {
    setError(''); setMessage('');
    if (!mayRecord || !readSnapshot || !canRecord) return;
    if (!scope.grades.length || !scope.locales.length || !scope.jurisdictions.length || !paths.length || !sources.length || !lines(claims).length || !rationale.trim()) {
      setError('Choose the scope you reviewed and select the content and sources you checked, then add your notes.'); return;
    }
    const payload = { expectedLockVersion: snapshot.lockVersion, expectedContentChecksum: snapshot.contentChecksum,
      kind, scope, contentPaths: paths, sourceIds: sources, supportedClaims: lines(claims), applicabilityRationale: rationale.trim() };
    setBusy(true);
    try {
      const next = await recordReviewEvidence(target, { ...payload, idempotencyKey: requestKey(payload) });
      setSnapshot(next); onSnapshotMutation?.(next); setReadSnapshot(false); setMessage('Review evidence saved and verified. Approval and publication are separate actions.');
    } catch (caught) { const reason = caught instanceof Error ? caught.message : '';
      if (/^Source .* is missing, pending/.test(reason)) setError('Choose sources with a current, dated review.');
      else if (/^Content path |^Review requires content paths/.test(reason)) setError('Choose the text you checked and the sources that support it.');
      else if (/needs an actual subject-guidance path/.test(reason)) setError('Select guidance for each grade you reviewed.');
      else setError(reason || 'Unable to save your review. Your notes are kept for retry.'); }
    finally { setBusy(false); }
  };
  const revoke = async (receiptId: string) => {
    const reason = reasons[receiptId]?.trim();
    if (!mayRecord || !reason) { setError('Provide a reason for revoking this review.'); return; }
    const payload = { expectedLockVersion: snapshot.lockVersion, expectedContentChecksum: snapshot.contentChecksum, reason };
    setBusy(true); setError(''); setMessage('');
    try {
      const next = await revokeReviewEvidence(target, receiptId, { ...payload, idempotencyKey: requestKey({ receiptId, ...payload }) });
      setSnapshot(next); onSnapshotMutation?.(next);
      setMessage('Review revocation saved and verified. The original review remains in the audit history.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to verify revocation.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">
    <div className="rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">Saved version · {snapshot.status === 'inReview' ? 'In review' : snapshot.status[0].toUpperCase() + snapshot.status.slice(1)}</span>
        <Button size="sm" disabled={busy || checks?.saving} onClick={reload} variant="link">Refresh</Button>
      </div>
      <h3 className="font-medium">{snapshot.coverage.complete ? 'Reviews complete' : 'Before publishing'}</h3>
      {!snapshot.coverage.complete && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{publicationSummary(snapshot).map(task => <li key={task}>{task}</li>)}</ul>}
    </div>
    {checks && <GuideSourceChecks key={snapshot.contentChecksum} actions={checks} snapshot={snapshot}
      mayCheck={mayRecord && signedIn} references={references} />}
    <details className="rounded-lg border p-4">
      <summary className="cursor-pointer font-medium">Saved text by language</summary>
      <dl className="mt-3 max-h-96 space-y-3 overflow-auto text-sm">
        {savedFields.map(item => <div key={item.path}>
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="[overflow-wrap:anywhere]">{item.text}</dd>
        </div>)}
      </dl>
    </details>
    {!mayRecord ? <p className="rounded-lg border p-4 text-sm">Read-only access. A verified human Admin must record or revoke evidence.</p> : !canRecord ? <p className="rounded-lg border p-4 text-sm">{snapshot.status !== 'draft' ? 'Evidence for this version is read-only.' : directApproval ? 'You can approve this draft before completing publication checks.' : 'Submit the draft for review before recording evidence.'}</p> : <details className="rounded-lg border p-4">
      <summary className="cursor-pointer font-medium">Record a review</summary>
      <fieldset disabled={busy} className="mt-4 space-y-4" aria-label="Record a review" onChange={() => { if (readSnapshot) setReadSnapshot(false); }}>
      <label className="block text-sm font-medium">Review type<NativeSelect className="mt-1 w-full" value={kind} onChange={(event) => { setKind(event.target.value as ReviewKind); setScope(emptyScope()); setPaths([]); setReadSnapshot(false); }}>
        <option value="factual">Factual accuracy</option><option value="translation">Language review</option><option value="grade">Grade suitability</option><option value="jurisdiction">State or union territory pathways</option>
      </NativeSelect></label>
      <ScopeChoices label="Languages reviewed" values={allowed.locales} selected={scope.locales} onChange={(locales) => setScope({ ...scope, locales })} />
      <ScopeChoices label="Grades reviewed" values={allowed.grades} selected={scope.grades} onChange={(grades) => setScope({ ...scope, grades })} />
      <ScopeChoices label="States and union territories reviewed" values={allowed.jurisdictions} selected={scope.jurisdictions} onChange={(jurisdictions) => setScope({ ...scope, jurisdictions })} />
      <p className="text-sm text-muted-foreground">Your review covers every combination selected above. Choose only those you checked.</p>
      <fieldset className="rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">Content reviewed ({paths.length})</legend>
        <div className="max-h-72 space-y-3 overflow-auto">
          {!fields.length && <p className="text-sm">No saved text is available for this review type.</p>}
          {fields.map(({ path, label, text }) => <label key={path} className="flex items-start gap-2 text-sm">
            <Input type="checkbox" checked={paths.includes(path)} onChange={event => {
              setReadSnapshot(false);
              setPaths(event.target.checked ? [...paths, path] : paths.filter(item => item !== path));
            }} />
            <span className="min-w-0 [overflow-wrap:anywhere]"><span className="block text-xs text-muted-foreground">{label}</span>{text}</span>
          </label>)}
        </div>
      </fieldset>
      <fieldset className="space-y-2 rounded-md border p-3 text-sm">
        <legend className="px-1 font-medium">Evidence sources</legend>
        {!references.length && <p>No sources in this saved guide.</p>}
        {references.map(source => <div key={source.id} className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
            <Input type="checkbox" disabled={!!checks && sourceState(source, now) !== 'Reviewed'} checked={sources.includes(source.id)}
              onChange={event => { setReadSnapshot(false); setSources(event.target.checked ? [...sources, source.id] : sources.filter(id => id !== source.id)); }} />
            {source.label} · {source.organization}{checks && ' · ' + sourceState(source, now)}
          </label>
          {originalAvailable(source) && <a className="underline" href={source.url} rel="noopener noreferrer" target="_blank">Open original</a>}
        </div>)}
      </fieldset>
      <Notes label="Supported claims (one per line)" value={claims} onChange={setClaims} hint="Describe the specific statements you checked." />
      <Notes label="Applicability rationale" value={rationale} onChange={setRationale} hint="Explain the evidence, limitations and why it supports the selected scope. Record unresolved issues in the content draft rather than attesting that they are reviewed." />
      <label className="flex items-start gap-2 text-sm"><Input type="checkbox" className="mt-1" checked={readSnapshot} onChange={(event) => setReadSnapshot(event.target.checked)} />I reviewed this exact saved snapshot and the stated evidence for the selected scope.</label>
      <Button disabled={!readSnapshot || busy} onClick={() => void record()} type="button">{busy ? 'Verifying…' : 'Record review evidence'}</Button>
    </fieldset></details>}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {message ? <p role="status" className="text-sm">{message}</p> : null}
    <section className="space-y-3"><h3 className="font-medium">Review receipts</h3>
      {!snapshot.receipts.length ? <p className="text-sm text-muted-foreground">No review receipts are recorded for this version.</p> : snapshot.receipts.map((receipt, index) => <article key={receipt.id} className="space-y-2 rounded-lg border p-4 text-sm">
        <p className="font-medium">{receipt.kind} · {receipt.revoked ? 'Revoked' : receipt.contentChecksum === snapshot.contentChecksum ? 'Current snapshot' : 'Stale content snapshot'}</p>
        <p>Review {index + 1} · {new Date(receipt.reviewedAt).toLocaleDateString()}</p>
        <p>Scope: {[...receipt.scope.locales, ...receipt.scope.grades, ...receipt.scope.jurisdictions].map(scopeLabel).join(', ') || 'Factual content'}</p>
        <p>{receipt.applicabilityRationale}</p>
        <details><summary className="cursor-pointer">Review details</summary>
        <p>{receipt.supportedClaims.join(' ')}</p>
        <p>{receipt.sourceIds.map(sourceLabel).join(', ')}</p>
        <ul>{receipt.contentPaths.map(path => <li key={path}>{fieldLabel(path)}</li>)}</ul>
      </details>
      {mayRecord && !receipt.revoked ? <div><Notes label={`Revocation reason for review ${index + 1}`} value={reasons[receipt.id] || ''} onChange={(reason) => setReasons({ ...reasons, [receipt.id]: reason })} /><Button disabled={busy || !reasons[receipt.id]?.trim()} variant="outline" onClick={() => void revoke(receipt.id)}>Revoke review</Button></div> : null}
      </article>)}
    </section>
  </div>;
}
function Notes({ label, value, onChange, hint }: { label: string; value: string; onChange: (value: string) => void; hint?: string }) {
  return <label className="block text-sm font-medium">{label}{hint ? <span className="mt-1 block text-xs font-normal text-muted-foreground">{hint}</span> : null}<Textarea className="mt-2 min-h-20 w-full" value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}
function ScopeChoices({ label, values, selected, onChange }: { label: string; values: string[]; selected: string[]; onChange: (value: string[]) => void }) {
  return <fieldset className="rounded-md border p-3"><legend className="px-1 text-sm font-medium">{label}</legend><div className="grid max-h-60 gap-2 overflow-auto sm:grid-cols-2">{values.map((value) => <label key={value} className="flex items-center gap-2 text-sm"><Input type="checkbox" checked={selected.includes(value)} onChange={(event) => onChange(event.target.checked ? [...selected, value] : selected.filter((item) => item !== value))} />{scopeLabel(value)}</label>)}</div></fieldset>;
}
