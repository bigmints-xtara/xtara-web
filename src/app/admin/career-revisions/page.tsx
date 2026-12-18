'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { readLocalProposal, sendLocalProposal, type LocalProposal } from '@/lib/local-career';
import { Card } from '@/components/ui/card';
import { xtaraApi } from '@/lib/api/client';

type Collection = 'dream_careers' | 'future_directions';
type Revision = {
  recordId: string;
  versionId: string;
  title: string;
  status: 'draft' | 'inReview' | 'approved';
  revision: number;
  updatedAt: string;
};
const labels = { inReview: 'In review', approved: 'Approved', draft: 'Draft' };
const groups = ['inReview', 'approved', 'draft'] as const;

async function load(collection: Collection, signal: AbortSignal) {
  const data = await xtaraApi.get<{ view: string; collection: Collection; items: Revision[] }>(
    '/admin/content/' + collection + '?view=career-revisions', { signal, cache: 'no-store' },
  );
  if (data.view !== 'career-revisions' || data.collection !== collection || !Array.isArray(data.items)
    || data.items.some(item => !groups.includes(item.status) || !item.recordId || !item.versionId)) {
    throw new Error('The API did not return the revision inbox. Check the Admin API version.');
  }
  return data.items.map(item => ({ ...item, collection }));
}

export default function CareerRevisionsPage() {
  const [items, setItems] = useState<(Revision & { collection: Collection })[] | null>(null);
  const [error, setError] = useState('');
  const [proposal, setProposal] = useState<LocalProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [reset, setReset] = useState(0);
  const [receipt, setReceipt] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([load('dream_careers', signal), load('future_directions', signal)])
      .then(results => {
        if (!signal.aborted) setItems(results.flat().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      })
      .catch(caught => {
        if (!signal.aborted) setError(caught instanceof Error ? caught.message : 'Unable to load revisions.');
      });
    return () => controller.abort();
  }, [attempt]);
  const reload = () => { setItems(null); setError(''); setAttempt(value => value + 1); };

  const choose = async (file?: File) => {
    setProblem('');
    setReceipt('');
    setProposal(null);
    if (!file) return;
    setBusy(true);
    try { setProposal(await readLocalProposal(file)); }
    catch { setProblem('Choose a valid local career proposal under 2 MB.'); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    if (!proposal || busy) return;
    setBusy(true);
    setProblem('');
    try {
      setReceipt(await sendLocalProposal(proposal));
      setReset(count => count + 1);
      setProposal(null);
      reload();
    } catch (caught) {
      setProblem(caught instanceof Error ? caught.message : 'Unable to submit. Check saved revisions before retrying.');
      reload();
    } finally { setBusy(false); }
  };
  return <div className="h-full overflow-y-auto">
    <div className="mx-auto max-w-4xl space-y-7 p-4 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Career revisions</h1>
          <p className="max-w-prose text-sm text-muted-foreground">Review proposed changes to Dream Careers and Career Directions. Learners see the current version until you publish.</p>
        </div>
        <Button variant="outline" onClick={reload} disabled={!items && !error}><RefreshCw />{error ? 'Retry' : 'Refresh'}</Button>
      </header>
      <Card className="gap-3 p-4 shadow-none">
        <label htmlFor="local-proposal" className="font-medium">Submit a local proposal</label>
        <p className="text-sm text-muted-foreground">Choose one file from your refinement harness. New sources stay in draft.</p>
        <Input className="min-h-11 py-2" id="local-proposal" type="file" accept=".json" disabled={busy}
          key={reset} onChange={event => { void choose(event.target.files?.[0]); }} />
        {proposal && <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 break-words text-sm">{proposal.kind === 'guide' ? 'Dream Career' : 'Career Direction'} · {proposal.id} · Based on revision {proposal.revision}</p>
          <Button disabled={busy || !items} onClick={submit}>{busy ? 'Submitting…' : 'Submit for review'}</Button>
        </div>}
        {problem && <p role="alert" className="break-words text-sm text-destructive">{problem}</p>}
        {receipt && <p role="status" className="break-all text-sm">In review · {receipt}</p>}
      </Card>
      {error ? <p role="alert" className="text-destructive">{error}</p> : !items ?
        <p role="status">Loading revisions…</p> : !items.length ?
        <Card className="p-6 text-center text-muted-foreground">No pending career revisions.</Card> :
        groups.map(status => {
          const rows = items.filter(item => item.status === status);
          return rows.length ? <section key={status} className="space-y-3">
            <h2 className="flex items-center gap-2 font-semibold">{labels[status]} <Badge variant="secondary">{rows.length}</Badge></h2>
            <Card className="gap-0 divide-y overflow-hidden py-0 shadow-none">
              {rows.map(row => {
                const career = row.collection === 'dream_careers';
                return <Link key={row.versionId}
                  href={'/admin/' + (career ? 'dream-careers/' : 'future-directions/') + encodeURIComponent(row.recordId)}
                  className="flex min-h-16 items-center justify-between gap-3 p-4 hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <div className="min-w-0 space-y-1">
                    <p className="break-words font-medium">{row.title}</p>
                    <p className="text-sm text-muted-foreground">{career ? 'Dream Career' : 'Career Direction'} · Revision {row.revision}</p>
                  </div>
                  <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>;
              })}
            </Card>
          </section> : null;
        })}
    </div>
  </div>;
}
