'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronRight, RefreshCw, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { requests, stateLabels, type RequestItem } from '@/lib/career-refinement';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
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
  const [items, setItems] = useState<(Revision & { collection: Collection; job?: RequestItem })[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([load('dream_careers', signal), load('future_directions', signal), requests(signal)])
      .then(results => {
        if (signal.aborted) return;
        const [careers, directions, jobs] = results;
        const pending = new Map(jobs.filter(job => job.state !== 'inReview').map(job => [job.versionId, job]));
        setItems([...careers, ...directions].map(row => ({
          ...row, job: row.status === 'draft' ? pending.get(row.versionId) : undefined,
        })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      })
      .catch(caught => {
        if (!signal.aborted) setError(caught instanceof Error ? caught.message : 'Unable to load revisions.');
      });
    return () => controller.abort();
  }, [attempt]);
  const reload = () => { setItems(null); setError(''); setAttempt(value => value + 1); };

  const query = search.trim().toLowerCase();
  const rows = (items ?? []).filter(row =>
    (filter === 'all' || filter === (row.job?.state ?? row.status)) &&
    [row.title, row.recordId, row.job?.requirements.at(-1)].some(value => value?.toLowerCase().includes(query))
  );

  return <div className="h-full overflow-y-auto bg-background">
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:p-8">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Career revisions</h1>
          <p className="mt-1 text-sm text-muted-foreground/80">Learners see the current version until you publish.</p>
        </div>
        <Button variant="ghost" aria-label={error ? 'Retry' : 'Refresh'} onClick={reload} disabled={!items && !error}>
          <RefreshCw /><span className="hidden sm:inline">{error ? 'Retry' : 'Refresh'}</span>
        </Button>
      </header>
      {error ? <p role="alert" className="border-l-4 border-destructive px-3 py-2 text-foreground [overflow-wrap:anywhere]">{error}</p> : !items ?
        <p role="status">Loading revisions…</p> : <>
        {items.length > 0 ? <>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0 flex-[1_1_16rem]">
              <Search aria-hidden className="absolute left-3 top-3 size-4 text-muted-foreground/80" />
              <Input type="search" className="h-10 pl-9 placeholder:text-muted-foreground/70" aria-label="Search revisions" placeholder="Search careers and directions" value={search} onChange={event => setSearch(event.target.value)} />
            </div>
            <NativeSelect aria-label="Revision status" className="w-full sm:w-52" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {Object.entries({ ...labels, ...stateLabels }).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </NativeSelect>
          </div>
          <div>
            <p role="status" className="pb-2 text-sm text-muted-foreground/80">{rows.length} of {items.length} {items.length === 1 ? 'revision' : 'revisions'}</p>
            <ul className="divide-y border-y">
              {rows.map(({ job, ...row }) => {
                const career = row.collection === 'dream_careers';
                return <li key={row.versionId}>
                  <Link href={'/admin/' + (career ? 'dream-careers/' : 'future-directions/') + encodeURIComponent(row.recordId)}
                    className="flex items-center gap-3 rounded-sm py-4 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-2">
                    <div className="min-w-0 flex-1 space-y-1.5 [overflow-wrap:anywhere]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold">{row.title}</p>
                        <Badge variant={row.status === 'inReview' ? 'secondary' : 'outline'}
                          className={job?.state === 'blocked' ? 'border-destructive text-foreground' : undefined}>
                          {job ? stateLabels[job.state] : labels[row.status]}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground/80">{career ? 'Dream Career' : 'Future Direction'} · Revision {row.revision}
                        {job?.tool && job.state !== 'queued' && <> · <span>{job.tool}</span></>}
                      </p>
                      {job && <p className="line-clamp-2 whitespace-pre-wrap text-sm">{job.requirements.at(-1)}</p>}
                      {job?.reason && <p className="text-sm font-medium text-foreground">{job.reason}</p>}
                    </div>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/80" />
                  </Link>
                </li>;
              })}
            </ul>
            {!rows.length && <div className="py-6 text-center">
              <p className="text-sm">No matching revisions.</p>
              <Button variant="link" onClick={() => { setFilter('all'); setSearch(''); }}>Clear filters</Button>
            </div>}
          </div>
        </> : <p className="border-y py-10 text-center text-muted-foreground/80">No pending career revisions.</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="text-muted-foreground/80">Request a refinement from</span>
          <Link className="font-medium text-primary underline underline-offset-4" href="/admin/dream-careers">Dream Careers</Link>
          <Link className="font-medium text-primary underline underline-offset-4" href="/admin/future-directions">Future Directions</Link>
        </div>
      </>}
    </div>
  </div>;
}
