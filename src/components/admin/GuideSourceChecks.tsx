'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { reviewFields } from '@/lib/career-review-fields';
import type { CareerContentVersion } from '@/lib/career-content-versions';
import type { ReviewSnapshot } from '@/lib/career-review-evidence';
import { sourceNeedsCheck } from '@/lib/guide-source-checks';
import type { CareerProfileSource } from '@/types/dream-career-student-guide';

export type SourceCheckActions = {
  active: CareerContentVersion;
  saving: boolean;
  save: (ids: string[]) => Promise<void>;
};

// Prefer a specific citation on the nearest parent, including a grade facet.
// Guide-wide provenance is context, never a claim-specific citation.
function sourceClaims(content: ReviewSnapshot['content']) {
  const grouped = new Map<string, ReturnType<typeof reviewFields>>();
  const guide = content.studentGuide as { provenance?: { sourceIds?: string[] } };
  for (const field of reviewFields(content, 'factual')) {
    if (!field.path.startsWith('studentGuide.')) continue;
    let value: unknown = guide;
    let ids: string[] | undefined;
    for (const part of field.path.split('.').slice(1)) {
      if (!value || typeof value !== 'object') break;
      const row = value as Record<string, unknown>;
      if (Array.isArray(row.sourceIds)) ids = row.sourceIds as string[];
      value = row[part];
    }
    const overview = !ids && /^studentGuide\.aboutCareer\.(whatYouDo|whyItMatters)$/.test(field.path);
    if (overview) ids = guide.provenance?.sourceIds;
    for (const id of ids ?? []) {
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id)!.push({
        ...field,
        label: (overview ? 'Guide context · ' : '') + field.label.replace(/^English · /, ''),
      });
    }
  }
  return grouped;
}

export function originalAvailable(source: CareerProfileSource) {
  try {
    const url = new URL(source.url);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

export function sourceState(source: CareerProfileSource, now: number) {
  if (source.reviewStatus === 'rejected') return 'Rejected';
  if (!originalAvailable(source)) return 'Link unavailable';
  if (source.staleAfter !== undefined && !(Date.parse(source.staleAfter) > now)) return 'Expired';
  if (source.reviewStatus === 'reviewed' && source.lastVerifiedAt && Date.parse(source.lastVerifiedAt) <= now) return 'Reviewed';
  return sourceNeedsCheck(source) ? 'Pending' : 'Needs correction';
}

export function GuideSourceChecks({ actions, snapshot, mayCheck, references }: {
  actions: SourceCheckActions;
  snapshot: ReviewSnapshot;
  mayCheck: boolean;
  references: CareerProfileSource[];
}) {
  const { active, saving, save } = actions;
  const [now] = useState(() => Date.now());
  const [opened, setOpened] = useState<string[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [error, setError] = useState('');
  const writing = useRef(false);
  const matches = snapshot.versionId === active.id && snapshot.lockVersion === active.lockVersion && snapshot.status === active.status;
  const editable = matches && mayCheck && active.status === 'draft';
  const pending = references.filter(source => source.reviewStatus === 'pending');
  const unavailable = references.filter(source => !['Pending', 'Reviewed'].includes(sourceState(source, now)));
  const claims = sourceClaims(snapshot.content);
  const submit = async () => {
    if (writing.current || saving || !editable || !checked.length) return;
    writing.current = true;
    setError('');
    try {
      await save(checked);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not verify this save. Reload the page and check the draft.');
    } finally {
      writing.current = false;
    }
  };

  return <section aria-label="Guide sources" className="space-y-3 rounded-lg border p-4 text-sm [overflow-wrap:anywhere]">
    <h3 className="text-base font-medium">Guide sources · {pending.length} pending</h3>
    {!matches ? <p role="alert">This version has changed. Reload the page to see the latest draft.</p>
      : !mayCheck ? <p>Only a human Admin can save source checks.</p>
      : references.some(sourceNeedsCheck) && (editable
        ? <p>Open each original and compare it with the saved claims below. Leave uncertain claims unchecked. Saving updates this draft only. Approval and review evidence are separate steps.</p>
        : <p>To change source checks, choose <strong>Back to draft</strong> above and reopen <strong>Review evidence</strong>. This clears the current {active.status === 'approved' ? 'approval' : 'submission'}. An Admin must approve the updated guide before publication.</p>)}
    {unavailable.length > 0 && <p>Ask an editor to correct unavailable, rejected or outdated sources before publication.</p>}
    {!references.length && <p>This guide has no saved sources.</p>}
    <div className="divide-y">
      {references.map(source => {
        const items = claims.get(source.id) ?? [];
        const needsCheck = sourceNeedsCheck(source);
        const linked = originalAvailable(source);
        const status = checked.includes(source.id) ? 'Selected' : sourceState(source, now);
        return <details key={source.id} className="py-2">
          <summary className="cursor-pointer py-1 font-medium">{source.label} · {status}</summary>
          <p className="text-muted-foreground">{source.organization}{source.lastVerifiedAt && ' · Last checked ' + source.lastVerifiedAt.slice(0, 10)}</p>
          {linked ? <a className="inline-block py-2 font-medium underline underline-offset-4" target="_blank" rel="noopener noreferrer"
            href={source.url} onClick={() => setOpened(ids => ids.includes(source.id) ? ids : [...ids, source.id])}
            aria-label={'Open original for ' + source.label}>Open original ↗</a> : <p>Source link unavailable.</p>}
          {items.length ? <dl className="space-y-2">
            {items.map(item => <div key={item.path}>
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="whitespace-pre-line">{item.text}</dd>
            </div>)}
          </dl> : <p>No saved claim cites this source. Ask the editor to check the reference.</p>}
          {editable && needsCheck && linked && !!items.length && <label className="mt-3 flex items-start gap-2 py-2 font-medium">
            <Input type="checkbox" className="mt-0.5" disabled={saving || !opened.includes(source.id)}
              checked={checked.includes(source.id)} onChange={event => {
                setError('');
                setChecked(event.target.checked ? [...checked, source.id] : checked.filter(id => id !== source.id));
              }} />
            I checked the original and it supports the cited claims.
          </label>}
        </details>;
      })}
    </div>
    {editable && references.some(sourceNeedsCheck) && <Button type="button" disabled={!checked.length || saving} onClick={() => void submit()}>
      {saving ? 'Saving checks…' : 'Save source checks (' + checked.length + ')'}
    </Button>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
  </section>;
}
