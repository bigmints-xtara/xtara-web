'use client';

import { useRef, useState } from 'react';
import { Dialog } from 'radix-ui';
import { ArrowUpRight, CheckCircle2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { CuratedCareerSource as Source } from '@/types/curated-career';
import {
  approveAndPublishSource, canReviewSource, isPublished, isReviewed, sourceName, type useLinkedSources,
} from '@/lib/career-source-review';

export default function LinkedSourceReview({ ids, sources, mayApprove, onChange }: {
  ids: string[];
  sources: ReturnType<typeof useLinkedSources>;
  mayApprove: boolean;
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const writing = useRef(false);
  const { rows, blocked, update, refresh } = sources;
  const pending = ids.filter(id => !isPublished(rows?.get(id)));
  const single = ids.length === 1;
  const review = async (source: Source) => {
    if (writing.current || !mayApprove || !canReviewSource(source)) return;
    writing.current = true;
    setBusy(source.id);
    try {
      const published = await approveAndPublishSource(source);
      update(published);
      onChange();
      if (pending.length === 1) setOpen(false);
    } catch {
      setError('We couldn’t confirm publication. Refresh to check the latest source before continuing.');
    } finally {
      writing.current = false;
      setBusy('');
    }
  };
  const retry = () => { setError(''); refresh(); onChange(); };
  return <Dialog.Root open={open} onOpenChange={next => { if (!writing.current) setOpen(next); }}>
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span role="status" className="flex min-w-0 items-center gap-2 text-muted-foreground">
        {!rows ? 'Checking sources…' : !blocked ? <><CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
          {single ? 'Source published' : 'All sources published'}</>
          : single ? <span className="[overflow-wrap:anywhere]">{rows.get(ids[0]) ? sourceName(rows.get(ids[0])) + ' is unpublished' : 'Source unavailable'}</span>
          : pending.length + (pending.length === 1 ? ' unpublished source' : ' unpublished sources')}
      </span>
      <Dialog.Trigger asChild>
        <Button variant={blocked ? 'outline' : 'link'} size="sm" disabled={!rows} type="button">
          {blocked ? 'Review' : 'View'} {single ? 'source' : 'sources'}
        </Button>
      </Dialog.Trigger>
    </div>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[88dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-background p-5 shadow-lg [overflow-wrap:anywhere] sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <Dialog.Title className="text-lg font-semibold">{blocked ? 'Review' : 'Published'} {single ? 'source' : 'sources'}</Dialog.Title>
          <Dialog.Close asChild><Button size="icon" variant="ghost" disabled={!!busy} aria-label="Close"><X /></Button></Dialog.Close>
        </div>
        <Dialog.Description className="mt-1 text-sm text-muted-foreground">
          {!blocked ? 'These sources are published in the shared library.' : mayApprove
            ? 'You’re approving this source for the shared library. The career version stays unchanged.'
            : 'An administrator must approve and publish the linked sources.'}
        </Dialog.Description>
        {error && <p role="alert" className="mt-3 text-sm">{error} <Button variant="link" onClick={retry}>Refresh sources</Button></p>}
        {!rows ? <p role="status" className="mt-4">Checking sources…</p> :
          <div className="mt-4 divide-y">{[...pending, ...ids.filter(id => !pending.includes(id))].map(id => {
            const row = rows.get(id);
            if (!row) return <div key={id} className="py-3 text-sm" role="alert">Couldn’t load a linked source. <Button disabled={!!busy} onClick={retry} variant="outline" size="sm">Retry</Button></div>;
            return <section key={id} className="space-y-2 py-4 text-sm first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <h3 className="text-base font-semibold">{sourceName(row)}</h3>
                <span className="text-muted-foreground">{isPublished(row) ? 'Published' : isReviewed(row) ? 'Approved' : row.status === 'retired' ? 'Archived' : row.status === 'inReview' ? 'In review' : 'Draft'}</span>
              </div>
              <p>{row.organization}</p>
              {row.lastVerifiedAt && <p className="text-muted-foreground">Last verified {new Date(row.lastVerifiedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</p>}
              {row.review?.notes && <p>{row.review.notes}</p>}
              {/^https?:\/\//i.test(row.url) && <a href={row.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium underline underline-offset-4">Open original <ArrowUpRight className="size-4" aria-hidden /></a>}
              {!isPublished(row) && mayApprove && (canReviewSource(row) ?
                <div className="pt-2 sm:text-right"><Button disabled={!!busy || !!error} className="w-full sm:w-auto" onClick={() => void review(row)}>
                  {busy === id ? 'Publishing…' : isReviewed(row) ? 'Publish source' : 'Approve & publish source'}
                </Button></div> : <p role="alert">This source is incomplete or archived. Check its details before publication.</p>)}
            </section>;
          })}</div>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
