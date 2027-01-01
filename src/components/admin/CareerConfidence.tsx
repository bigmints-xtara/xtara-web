'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Dialog } from 'radix-ui';
import { ArrowLeft, ArrowDownUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { xtaraApi } from '@/lib/api/client';

const endpoint = '/admin/career-catalog/confidence';
type Score = {
  id: string; title: string; revision: number; hidden: boolean; verified: boolean; canRestore: boolean;
  provisional: boolean; complete: boolean; reviewed: number; total: number; score: number; weak: boolean;
  pending?: { revision: number; status: string };
  required: string[]; fields: {label: string; points: number; max: number; reason: string}[];
};
type Result = { rows: Score[]; stamp: string; bar: number };
type Preview = {
  token: string; action: 'unpublish' | 'restore'; blocked: string[];
  changed: { id: string; title: string; dependent: boolean }[];
  impact: { title: string; before: number; after: number }[];
};

export function useConfidence(uid: string | undefined, refresh: string) {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([uid, refresh, attempt]);
  const [state, setState] = useState<{key:string; data?:Result}>();
  useEffect(() => {
    if (!uid) return;
    const controller = new AbortController();
    const {signal} = controller;
    void xtaraApi.get<Result>(endpoint, {cache:'no-store', expectedUserId: uid, signal}).then(data => {
      if (!data.stamp || !Array.isArray(data.rows) || data.rows.some(row =>
        !Array.isArray(row.required) || !Array.isArray(row.fields) || typeof row.hidden !== 'boolean')) throw new Error();
      if (!signal.aborted) setState({key, data});
    }).catch(() => { if (!signal.aborted) setState({key}); });
    return () => controller.abort();
  }, [uid,key]);
  const data = state?.key === key ? state.data : undefined;
  return {data, failed: state?.key === key && !data, retry: () => setAttempt(value => value+1),
    replace: (saved: Result) => setState({key, data:saved})};
}

export function visibilityLabel(row: Pick<Score, 'hidden' | 'revision'> | undefined, settled: boolean, withRevision = false) {
  if (!row) return settled ? 'Visibility unavailable' : 'Checking visibility…';
  const state = row.hidden ? 'Unpublished' : withRevision ? 'Live' : 'Published';
  return withRevision ? state + ' v' + row.revision : state;
}

function reviewLabel(row: Score) {
  if (!row.verified) return 'Check version';
  if (row.provisional) return 'Provisional';
  return row.complete ? 'Sources reviewed' : 'Review pending';
}

export function ConfidenceScore({row, compact=false}: {row: Score; compact?:boolean}) {
  return <Dialog.Root>
    <Dialog.Trigger asChild>
      <Button variant="link" size="sm" className="relative z-10 h-auto px-0 py-1 text-sm tabular-nums"
        aria-label={'Confidence for '+row.title+', '+row.score+' out of 100'}>
        {!compact && 'Confidence '}{row.score}/100
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-background p-5 text-sm shadow-lg">
        <Dialog.Title className="text-lg font-semibold">{row.title}</Dialog.Title>
        <Dialog.Description className="mt-1 mb-3 text-muted-foreground">
          English v{row.revision} · {reviewLabel(row)} · {row.hidden ? 'Unpublished' : 'Visible'}
        </Dialog.Description>
        <p className="flex justify-between font-semibold">Confidence <span>{row.score}/100</span></p>
        {row.pending && <p className="mt-1">Version {row.pending.revision} is separate from this score.</p>}
        {row.required.length > 0 && <p className="mt-2 font-medium">Missing · {row.required.join(', ')}</p>}
        <dl className="my-3 divide-y border-y">{row.fields.map(field => <div key={field.label} className="py-2">
          <dt className="flex justify-between gap-3 font-medium">{field.label}<span className="tabular-nums">{field.points}/{field.max}</span></dt>
          <dd className="text-muted-foreground">{field.reason}</dd>
        </div>)}</dl>
        <p className="text-muted-foreground">Pending citations count toward coverage. Only current, reviewed sources count toward source review.</p>
        <div className="mt-4 flex justify-end"><Dialog.Close asChild><Button>Close</Button></Dialog.Close></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function ConfidenceTable({ confidence, uid, canChange, onBack }: {
  confidence: ReturnType<typeof useConfidence>; uid:string; canChange:boolean; onBack:()=>void;
}) {
  const {data, failed, retry, replace} = confidence;
  const [filter,setFilter] = useState('all');
  const [ascending,setAscending] = useState(true);
  const [search,setSearch] = useState('');
  const [ids,setIds] = useState<string[]>([]);
  const [preview,setPreview] = useState<Preview>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState(false);
  const restore = filter === 'hidden';
  const action = restore ? 'restore' : 'unpublish';
  const rows = (data?.rows ?? []).filter(row => row.title.toLowerCase().includes(search.trim().toLowerCase()) &&
    (filter === 'all' || (restore ? row.hidden : !row.hidden && (filter === 'weak' ? row.weak : !row.complete))))
    .sort((a,b) => (ascending ? a.score-b.score : b.score-a.score) || a.title.localeCompare(b.title));
  const eligible = (row:Score) => canChange && row.verified && (restore ? row.hidden && row.canRestore : !row.hidden && row.weak);
  const selectable = rows.filter(eligible);
  const clear = () => { setPreview(undefined); setIds([]); setMessage(''); setError(false); };
  async function decide() {
    if (!data || !ids.length || !canChange || busy || error || preview?.blocked.length) return;
    setBusy(true);
    try {
      const payload = {action, ids, stamp:data.stamp};
      if (!preview) {
        const result = await xtaraApi.post<Preview>(endpoint, {...payload,stage:'preview'}, {expectedUserId:uid});
        if (result.action !== action || !result.token || !ids.every(id=>result.changed.some(item=>item.id===id))) throw new Error();
        setPreview(result);
      } else {
        const result = await xtaraApi.post<Result & {verified:boolean;count:number}>(endpoint,
          {...payload,stage:'apply',token:preview.token}, {expectedUserId:uid});
        if (!result.verified || result.count !== preview.changed.length || !result.stamp || data.stamp === result.stamp ||
            !preview.changed.every(item=>result.rows.some(row=>row.id===item.id && row.hidden===!restore))) throw new Error();
        replace(result);
        clear();
        setMessage(result.count+' '+(result.count===1?'career':'careers')+(restore?' restored.':' unpublished.'));
      }
    } catch {
      setError(true);
      setPreview(undefined);
      setIds([]);
    } finally { setBusy(false); }
  }
  return <section aria-label="Career confidence" className="space-y-4 text-sm">
    <Button variant="ghost" size="sm" className="px-0" onClick={onBack} disabled={busy}><ArrowLeft />All careers</Button>
    {!data || error ? failed || error ? <div role="alert">Couldn’t verify the latest scores or visibility. <Button variant="link" onClick={()=>{clear();retry();}}>Refresh</Button></div>
      : <p role="status">Checking English guidance…</p> : <>
      <p className="text-muted-foreground">English guidance · Check scores below {data.bar} or missing required evidence. Select a score to see why.</p>
      <div className="flex flex-wrap gap-2">
        <Input type="search" className="min-w-36 flex-1" placeholder="Search careers" aria-label="Search careers" value={search} disabled={busy}
          onChange={e=>{setSearch(e.target.value);clear();}} />
        <NativeSelect aria-label="Confidence filter" value={filter} disabled={busy} onChange={e=>{setFilter(e.target.value);clear();}}>
          <option value="all">All scores</option><option value="weak">Needs work</option>
          <option value="pending">Source review pending</option><option value="hidden">Unpublished</option>
        </NativeSelect>
        <Button variant="outline" disabled={busy} onClick={()=>setAscending(!ascending)}><ArrowDownUp />{ascending?'Weakest first':'Strongest first'}</Button>
      </div>
      {message && <p role="status">{message}</p>}
      {canChange && !!selectable.length && <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={()=>{setIds(selectable.map(r=>r.id));setMessage('');}}>
          {restore?'Select unpublished':'Select weak careers'} ({selectable.length})
        </Button>
        {!!ids.length && <><Button variant="ghost" size="sm" disabled={busy} onClick={clear}>Clear</Button>
          <Button className="ml-auto" disabled={busy} onClick={()=>void decide()}>{busy?'Checking…':'Preview '+(restore?'restore':'unpublish')+' ('+ids.length+')'}</Button></>}
      </div>}
      {!rows.length ? <p role="status">No matching careers.</p> : <Table className="table-fixed" aria-label="Confidence scores">
        <TableHeader><TableRow>{canChange && <TableHead className="w-9 p-0"><span className="sr-only">Select</span></TableHead>}
          <TableHead className="px-1">Career</TableHead><TableHead className="hidden sm:table-cell">Source review</TableHead>
          <TableHead className="w-20 px-1 text-right sm:w-28">Score</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map(row=><TableRow key={row.id}>
          {canChange && <TableCell className="p-0">{eligible(row) && <label className="flex min-h-11 items-center justify-center">
            <Input type="checkbox" aria-label={'Select '+row.title} checked={ids.includes(row.id)} disabled={busy}
              onChange={e=>{setMessage('');setIds(e.target.checked?[...ids,row.id]:ids.filter(id=>id!==row.id));}} /></label>}</TableCell>}
          <TableCell className="px-1 whitespace-normal [overflow-wrap:anywhere]">
            <Link className="font-medium hover:underline" href={'/admin/dream-careers/'+encodeURIComponent(row.id)}>{row.title}</Link>
            <div className="text-xs text-muted-foreground">v{row.revision} · {row.hidden?'Unpublished':reviewLabel(row)}
              {row.pending && ' · v'+row.pending.revision+' '+(row.pending.status==='inReview'?'in review':row.pending.status)}</div>
            {row.hidden && !row.canRestore && <p>Review the changed version before restoring.</p>}
            <div className="text-xs sm:hidden">{row.reviewed}/{row.total} sources reviewed</div>
          </TableCell>
          <TableCell className="hidden sm:table-cell">{row.reviewed} of {row.total} reviewed</TableCell>
          <TableCell className="px-1 text-right"><ConfidenceScore row={row} compact/>{row.weak && <div className="text-xs">Needs work</div>}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
      <Dialog.Root open={!!preview} onOpenChange={open=>{if(!open && !busy)setPreview(undefined);}}>
        {preview && <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50"/>
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-background p-5 shadow-lg">
            <Dialog.Title className="text-lg font-semibold">{restore?'Restore':'Unpublish'} {preview.changed.length} {preview.changed.length===1?'career':'careers'}?</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">{restore?'Learners will see these careers again.':'Learners will no longer see these careers. You can restore them under Unpublished.'} Versions and approvals stay unchanged.</Dialog.Description>
            <h3 className="mt-4 mb-1 font-medium">Careers per direction</h3>
            {preview.impact.map(item=><p className="flex justify-between gap-3 py-1 text-sm" key={item.title}>{item.title}<span className="shrink-0 tabular-nums">{item.before} → {item.after}</span></p>)}
            <h3 className="mt-4 mb-1 font-medium">Affected careers</h3>
            <ul className="space-y-1 text-sm">{preview.changed.map(item=><li key={item.id}>{item.title}{item.dependent && <strong> · Included with parent</strong>}</li>)}</ul>
            {preview.blocked.map(text=><p role="alert" key={text} className="mt-3 text-sm font-medium">{text}</p>)}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Dialog.Close asChild><Button variant="outline" disabled={busy}>Cancel</Button></Dialog.Close>
              <Button disabled={busy || !!preview.blocked.length} onClick={()=>void decide()}>{busy?'Saving…':(restore?'Restore':'Unpublish')+' '+preview.changed.length}</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>}
      </Dialog.Root>
    </>}
  </section>;
}
