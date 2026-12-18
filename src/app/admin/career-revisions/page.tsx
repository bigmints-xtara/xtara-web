'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { requests, stateLabels, type RequestItem } from '@/lib/career-refinement';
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
  const [queue, setQueue] = useState<RequestItem[]>([]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([load('dream_careers', signal), load('future_directions', signal), requests(signal)])
      .then(results => {
        if (signal.aborted) return;
        const [careers, directions, jobs] = results;
        const versions = [...careers, ...directions];
        const pending = jobs.filter(job => job.state !== 'inReview' && versions.some(row =>
          row.versionId === job.versionId && row.status === 'draft'));
        setQueue(pending);
        setItems(versions.filter(row => !pending.some(job => job.versionId === row.versionId))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      })
      .catch(caught => {
        if (!signal.aborted) setError(caught instanceof Error ? caught.message : 'Unable to load revisions.');
      });
    return () => controller.abort();
  }, [attempt]);
  const reload = () => { setItems(null); setError(''); setAttempt(value => value + 1); };

  return <div className="h-full overflow-y-auto">
    <div className="mx-auto max-w-4xl space-y-7 p-4 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Career revisions</h1>
          <p className="max-w-prose text-sm text-muted-foreground">Review proposed changes to Dream Careers and Career Directions. Learners see the current version until you publish.</p>
        </div>
        <Button variant="outline" onClick={reload} disabled={!items && !error}><RefreshCw />{error ? 'Retry' : 'Refresh'}</Button>
      </header>
      {items && <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-semibold">Refinement queue <Badge variant="secondary">{queue.length}</Badge></h2>
        <Card className="gap-0 divide-y overflow-hidden py-0 shadow-none">
          {!queue.length && <div className="space-y-2 p-4 text-sm">
            <p>Open a career or direction and choose <strong>Request refinement</strong> to add your requirements.</p>
            <div className="flex flex-wrap gap-4">
              <Link className="underline" href="/admin/dream-careers">Dream Careers</Link>
              <Link className="underline" href="/admin/future-directions">Career Directions</Link>
            </div>
          </div>}
          {queue.map(job => <Link key={job.requestId} className="block space-y-2 p-4 hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            href={'/admin/' + (job.collection === 'dream_careers' ? 'dream-careers/' : 'future-directions/') + encodeURIComponent(job.recordId)}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="break-words font-medium">{job.title}</p>
              <Badge variant="secondary">{stateLabels[job.state]}</Badge>
            </div>
            <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">{job.requirements.at(-1)}</p>
            {job.tool && job.state !== 'queued' && <p className="break-all text-sm">{job.tool}</p>}
            {job.reason && <p className="break-words text-sm text-destructive">{job.reason}</p>}
          </Link>)}
        </Card>
      </section>}

      {error ? <p role="alert" className="text-destructive">{error}</p> : !items ?
        <p role="status">Loading revisions…</p> : !items.length && !queue.length ?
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
