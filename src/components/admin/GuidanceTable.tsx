'use client';

import Link from 'next/link';
import { ConfidenceScore, ConfidenceTable, useConfidence, visibilityLabel } from './CareerConfidence';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Ellipsis, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { curatedDreamCareersConfig } from '@/lib/admin/configs/curatedDreamCareersConfig';
import { futureDirectionsConfig } from '@/lib/admin/configs/futureDirectionsConfig';
import { useAdminTableQuery, type AdminTableResult } from '@/lib/admin-table';
import { requests, stateLabels, type CareerCollection } from '@/lib/career-refinement';
import { loadRevisions, revisionLabels } from '@/lib/career-revisions';
import { languages, locales, summaryState, type GuidanceRecord } from '@/lib/guidance-languages';
import { AdminService } from '@/lib/services/adminService';
import { resolveAdminRole } from '@/lib/admin-access';
import { processSelection, type ApprovalIssue } from '@/lib/career-approval';
import type { Revision } from '@/lib/career-revisions';
import { cn } from '@/lib/utils';

const statuses: Record<string, string> = { published: 'Published', draft: 'Draft', inReview: 'In review', archived: 'Archived' };
const tools = {
  future_directions: [['Direction amendments', 'direction-amendments'], ['Assessment definitions', 'assessment-definitions'], ['Phase 1 review', 'dream-career-phase1-review']],
  dream_careers: [['Career sources', 'career-sources'], ['Catalogue readiness', 'mvp-readiness']],
};

async function currentWork(collection: CareerCollection, signal: AbortSignal) {
  const [versions, jobs] = await Promise.all([loadRevisions(collection, signal), requests(signal)]);
  const byVersion = new Map(jobs.filter(job => job.collection === collection).map(job => [job.versionId, job]));
  return new Map(versions.map(version => {
    const job = byVersion.get(version.versionId);
    const refining = job && job.recordId === version.recordId && version.status === 'draft' && job.state !== 'inReview';
    const state = refining
      ? (job.state === 'queued' ? 'Queued' : stateLabels[job.state]) : revisionLabels[version.status];
    return [version.recordId, { ...version, refining: refining && job.state !== 'blocked', label: 'v' + version.revision + ' · ' + state }];
  }));
}

export default function GuidanceTable({ collection }: { collection: CareerCollection }) {
  const { user, userProfile } = useAuth();
  const role = resolveAdminRole(userProfile);
  const canApprove = !!user && (role === 'super_admin' || role === 'admin');
  const directions = collection === 'future_directions';
  const title = directions ? 'Career directions' : 'Dream careers';
  const base = directions ? '/admin/future-directions' : '/admin/dream-careers';
  const [query, setQuery] = useAdminTableQuery({
    page: 1, pageSize: 20, search: '', filters: {}, sort: { field: 'title', direction: 'asc' },
  }, { sortFields: ['title'] }, base);
  const [attempt, setAttempt] = useState(0);
  const [list, setList] = useState<{ key: string; data?: AdminTableResult<GuidanceRecord> }>();
  const [work, setWork] = useState<{ key: string; data?: Awaited<ReturnType<typeof currentWork>> }>();
  const identity = JSON.stringify([user?.uid, role, collection]);
  const workKey = JSON.stringify([identity, attempt]);
  const [scoring, setScoring] = useState(false);
  const confidence = useConfidence(directions ? undefined : user?.uid, workKey);
  const key = JSON.stringify([workKey, query]);
  const data = list?.key === key ? list.data : undefined;
  const revisions = work?.key === workKey ? work.data : undefined;
  const retry = () => setAttempt(value => value + 1);
  const status = query.filters.status?.[0] ?? '';

  const [mode, setMode] = useState<'approve' | 'english' | 'provisional'>('approve');
  const provisional = mode === 'provisional';
  const publishing = mode !== 'approve';
  const hasApproved = revisions && Array.from(revisions.values()).some(item => item.status === 'approved');
  const provisionalMode = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState(new Map<string, Revision>());
  const [progress, setProgress] = useState<number | 'selecting' | null>(null);
  const [result, setResult] = useState<{ count: number; issues: ApprovalIssue[] }>();
  const [selectionError, setSelectionError] = useState('');
  const operation = useRef<AbortController | null>(null);
  const busy = progress !== null;
  const releaseMode = useRef<HTMLButtonElement>(null);
  const report = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (publishing && result) report.current?.focus();
  }, [publishing, result]);
  useEffect(() => {
    setSelected(new Map());
    setProgress(null);
    setResult(undefined);
    setSelectionError('');
    return () => { operation.current?.abort(); operation.current = null; };
  }, [identity, query.search, status, mode]);

  function candidate(row: GuidanceRecord) {
    const item = revisions?.get(row.id);
    if (!canApprove || !item || item.refining || row.deletedAt || ['retired', 'archived'].includes(row.status)) return;
    if (provisional) return role === 'super_admin' && item.status === 'approved' ? item : undefined;
    if (publishing) return !directions && item.status === 'approved' ? item : undefined;
    if (item.status === 'inReview' || (item.status === 'draft' && role === 'super_admin')) return item;
  }
  const page = data?.items.flatMap(row => candidate(row) ?? []) ?? [];
  const checked = page.filter(item => selected.has(item.recordId)).length;
  function toggle(items: Revision[], include: boolean) {
    setResult(undefined);
    setSelectionError('');
    setSelected(before => {
      const next = new Map(before);
      for (const item of items) {
        if (include) next.set(item.recordId, item);
        else next.delete(item.recordId);
      }
      return next;
    });
  }

  async function selectAll() {
    if (!data || !revisions || operation.current) return;
    if (data.totalPages === 1) { toggle(page, true); return; }
    const controller = new AbortController();
    operation.current = controller;
    setProgress('selecting');
    setSelectionError('');
    setResult(undefined);
    try {
      const service = directions ? new AdminService(futureDirectionsConfig) : new AdminService(curatedDreamCareersConfig);
      const seen = new Set<string>();
      const next = new Map<string, Revision>();
      for (let i = 1; i <= Math.ceil(data.total / 100); i++) {
        const batch = await service.getTable({ ...query, pageSize: 100, page: i });
        if (controller.signal.aborted) return;
        if (batch.total !== data.total || batch.page !== i) throw new Error();
        for (const row of batch.items) {
          seen.add(row.id);
          const item = candidate(row);
          if (item) next.set(row.id, item);
        }
      }
      if (seen.size !== data.total) throw new Error();
      setSelected(next);
      if (!next.size) setSelectionError(publishing ? 'No approved versions match these results.' : 'No versions are available to approve.');
    } catch {
      if (!controller.signal.aborted) setSelectionError('Could not select all results. Try again.');
    } finally {
      if (!controller.signal.aborted) { operation.current = null; setProgress(null); }
    }
  }

  async function processSelected() {
    if (!canApprove || !user || !selected.size || operation.current || !revisions) return;
    if (provisional) {
      if (role !== 'super_admin') return;
      if (!window.confirm(`Publish provisional English guidance for ${selected.size} approved ${directions ? 'career directions' : 'dream careers'}? Learners will see a provisional label immediately. Pending sources stay pending. Existing translations are preserved.`)) {
        provisionalMode.current?.focus();
        return;
      }
    } else if (publishing && !window.confirm(`Publish eligible English guides from ${selected.size} selected approved versions? Learners will see changes immediately. Guides with missing publication checks stay unpublished.`)) { releaseMode.current?.focus(); return; }
    const controller = new AbortController();
    operation.current = controller;
    setProgress(0);
    setResult(undefined);
    setSelectionError('');
    const issues = await processSelection(collection, [...selected.values()], user.uid, controller.signal, setProgress, provisional ? 'provisional' : publishing, role === 'super_admin');
    if (controller.signal.aborted) return;
    operation.current = null;
    setResult({ count: selected.size - issues.length, issues });
    setSelected(new Map());
    setProgress(null);
    retry();
  }

  useEffect(() => {
    const controller = new AbortController();
    currentWork(collection, controller.signal).then(data => {
      if (!controller.signal.aborted) setWork({ key: workKey, data });
    }).catch(() => { if (!controller.signal.aborted) setWork({ key: workKey }); });
    return () => controller.abort();
  }, [collection, workKey]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const service = directions ? new AdminService(futureDirectionsConfig) : new AdminService(curatedDreamCareersConfig);
        const result = await service.getTable(query);
        if (active) setList({ key, data: result });
      } catch { if (active) setList({ key }); }
    }, query.search ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [directions, key, query]);

  return <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6 lg:p-8">
    <header className="flex items-center justify-between gap-2">
      <h1 className="text-lg font-semibold tracking-tight sm:text-2xl">{title}
        {data && <span className="ml-2 text-sm font-normal tabular-nums text-muted-foreground">{data.total}</span>}
      </h1>
      <div className="flex items-center gap-1">
        <Button asChild size="sm"><Link href={base + '/new'} aria-label={directions ? 'New direction' : 'New career'}><Plus /><span className="hidden sm:inline">New</span></Link></Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="More tools"><Ellipsis /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {tools[collection].map(([label, path]) => <DropdownMenuItem key={path} asChild><Link href={'/admin/' + path}>{label}</Link></DropdownMenuItem>)}
            <DropdownMenuItem asChild><Link href="/admin/career-revisions">All revisions</Link></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
    {scoring && !directions && user ? <ConfidenceTable key={identity} confidence={confidence} uid={user.uid}
      canChange={role === 'super_admin'} onBack={() => { setScoring(false); retry(); }} /> : <>
    <div className="grid grid-cols-[minmax(0,1fr)_8.25rem] gap-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
      <div className="relative min-w-0">
        <Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
        <Input type="search" disabled={busy} className="h-10 pl-9" aria-label={'Search ' + title.toLowerCase()} placeholder="Search"
          value={query.search} onChange={event => setQuery({ ...query, page: 1, search: event.target.value })} />
      </div>
      <NativeSelect disabled={busy} className="w-full px-2 text-sm" aria-label="Publication status" value={status}
        onChange={event => setQuery({ ...query, page: 1, filters: event.target.value ? { status: [event.target.value] } : {} })}>
        <option value="">All statuses</option>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </NativeSelect>
    </div>
    {!directions && user && <div className="flex items-center gap-2 text-sm">
      <Button variant="outline" size="sm" disabled={busy || !!selected.size} onClick={() => {setMode('approve');setScoring(true);}}>
        Confidence{confidence.data ? ' · '+confidence.data.rows.filter(row=>row.weak && !row.hidden).length+' need work' : ''}
      </Button>
      {confidence.failed && <Button variant="link" size="sm" onClick={confidence.retry}>Retry scores</Button>}
    </div>}
    {canApprove && (publishing || hasApproved) && (!directions || role === 'super_admin') && <div className="flex flex-wrap items-center gap-2 text-sm">
      {!directions && <Button size="sm" variant={mode === 'english' ? 'default' : 'outline'} type="button" ref={releaseMode}
        aria-pressed={mode === 'english'} disabled={busy} onClick={() => setMode(mode === 'english' ? 'approve' : 'english')}>Publish English guides</Button>}
      {role === 'super_admin' && <Button size="sm" variant={provisional ? 'default' : 'outline'} type="button" ref={provisionalMode}
        aria-pressed={provisional} disabled={busy} onClick={() => setMode(provisional ? 'approve' : 'provisional')}>Publish provisional English</Button>}
      {mode === 'english' && <span>Only approved versions with completed publication checks can go live.</span>}
      {provisional && <span className="basis-full">One-time release for approved versions only. Learners see a provisional label. Pending sources stay pending and existing translations are preserved.</span>}
    </div>}
    {result && <div ref={report} tabIndex={-1} role="status" className="rounded-md text-sm focus-visible:ring-2 focus-visible:ring-ring">
      <p>{result.count} {provisional ? 'published as provisional English' : publishing ? 'published in English' : 'approved'}. {result.issues.length ? result.issues.length + (result.issues.length === 1 ? ' needs attention. ' : ' need attention. ') : ''}{!publishing && 'Nothing published.'}</p>
      {result.issues.length > 0 && <ul className="mt-2 max-h-44 space-y-1 overflow-auto">
        {result.issues.map(issue => <li key={issue.recordId}>
          <Link className="font-medium underline" href={base + '/' + encodeURIComponent(issue.recordId)}>{issue.title}</Link> · {issue.reason}
        </li>)}
      </ul>}
    </div>}
    {list?.key !== key ? <p role="status">Loading {title.toLowerCase()}…</p> : !data ?
      <p role="alert">Could not load {title.toLowerCase()}. <Button variant="outline" onClick={retry}>Try again</Button></p> :
      !data.items.length ? <div className="space-y-3 border-t py-10 text-center text-sm">
        <p role="status">{query.search || status || query.page > 1 ? 'No matching records.' : 'No records yet.'}</p>
        {(query.search || status || query.page > 1) && <Button variant="outline" onClick={() => setQuery({ ...query, page: 1, search: '', filters: {} })}>Reset filters</Button>}
      </div> : <>
        {work?.key === workKey && !revisions && <p role="alert" className="text-sm">Revision status unavailable. <Button variant="outline" size="sm" onClick={retry}>Retry</Button></p>}
        {canApprove && revisions && (page.length > 0 || selected.size > 0 || data.totalPages > 1) && (
          <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 bg-background py-1 text-sm">
            {selected.size > 0 && <span role="status" className="tabular-nums">{typeof progress === 'number'
              ? `${publishing ? 'Publishing' : 'Approving'} ${progress} of ${selected.size}…` : `${selected.size} selected`}</span>}
            {(data.totalPages > 1 || checked < page.length) && <Button variant="link" size="sm" className="px-0 text-foreground" disabled={busy} onClick={selectAll}>
              {progress === 'selecting' ? 'Selecting…' : data.totalPages > 1 ? 'Select all results' : 'Select all'}
            </Button>}
            {selected.size > 0 && <>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => toggle([...selected.values()], false)}>Clear</Button>
              <Button size="sm" disabled={busy} className="ml-auto" onClick={processSelected}>{publishing ? 'Publish selected' : 'Approve selected'}</Button>
            </>}
          </div>
        )}
        {selectionError && <p role="alert" className="text-sm">{selectionError}</p>}
        <Table aria-label={title} className="table-fixed border-y">
          <TableHeader><TableRow>
            {canApprove && <TableHead className="w-10 p-0">
              <label className="flex size-10 items-center justify-center">
                <Input type="checkbox" aria-label="Select all eligible versions on this page"
                  ref={input => { if (input) input.indeterminate = checked > 0 && checked < page.length; }}
                  disabled={busy || !page.length} checked={checked > 0 && checked === page.length}
                  onChange={event => toggle(page, event.target.checked)} />
              </label>
            </TableHead>}
            <TableHead className="pl-1">{directions ? 'Direction' : 'Career'}</TableHead>
            <TableHead className="w-28 px-1 sm:w-32">Status</TableHead>
            <TableHead className="hidden w-44 px-1 md:table-cell">Version</TableHead>
            <TableHead className="hidden w-40 px-1 sm:table-cell">Languages</TableHead>
            <TableHead className="w-5 px-0"><span className="sr-only">Open</span></TableHead>
          </TableRow></TableHeader>
          <TableBody>{data.items.map(row => {
            const score = confidence.data?.rows.find(item => item.id === row.id);
            const state = row.deletedAt || row.status === 'retired' ? 'archived' : row.status;
            const item = candidate(row);
            const version = revisions?.get(row.id)?.label ?? (revisions ? 'v' + (row.versionControl?.revision ?? row.version) : '—');
            const mapped = <span className="flex flex-wrap gap-x-2 text-xs">
              {locales.map(locale => {
                const coverage = summaryState(row, locale);
                const description = languages[locale] + ' title and summary: ' + coverage;
                return <span key={locale} title={description} className={cn('font-medium', coverage !== 'Mapped' && 'text-muted-foreground', coverage === 'Missing' && 'line-through', coverage === 'Partial' && 'underline decoration-dotted')}>
                  <span aria-hidden>{locale.toUpperCase()}</span><span className="sr-only">{description}</span>
                </span>;
              })}
            </span>;
            return <TableRow key={row.id} data-state={selected.has(row.id) ? 'selected' : undefined} className="group relative focus-within:bg-muted/60">
              {canApprove && <TableCell className="relative z-10 p-0">
                {item && <label className="flex size-10 cursor-pointer items-center justify-center">
                  <Input type="checkbox" aria-label={'Select ' + (row.translations?.en?.title || item.title)}
                    disabled={busy} checked={selected.has(row.id)} onChange={event => toggle([item], event.target.checked)} />
                </label>}
              </TableCell>}
              <TableCell className="py-3 pl-1 pr-2">
                <Link className="font-medium [overflow-wrap:anywhere] after:absolute after:inset-0 focus-visible:underline group-hover:underline underline-offset-4"
                  href={base + '/' + encodeURIComponent(row.id)}>{row.translations?.en?.title || row.slug || row.id}</Link>
                <div className="mt-1 sm:hidden">{mapped}</div>
                {score && <div className="text-xs text-muted-foreground"><ConfidenceScore compact row={score}/> · {score.provisional ? 'Provisional' : score.complete ? 'Sources reviewed' : 'Review pending'}</div>}
              </TableCell>
              <TableCell className="px-1">
                <span className="inline-flex items-center gap-2 text-sm"><span aria-hidden className={cn('size-1.5 rounded-full bg-muted-foreground', state === 'published' && (directions || (score && !score.hidden)) && 'bg-emerald-600 dark:bg-emerald-400', state === 'inReview' && 'bg-amber-500')} />{!directions && state === 'published' ? visibilityLabel(score, !!confidence.data || confidence.failed) : statuses[state] ?? state}</span>
                <div className="text-xs text-muted-foreground md:hidden">{version}</div>
              </TableCell>
              <TableCell className="hidden px-1 text-sm text-muted-foreground md:table-cell">{version}</TableCell>
              <TableCell className="hidden px-1 sm:table-cell">{mapped}</TableCell>
              <TableCell className="px-0"><ChevronRight className="size-4 text-muted-foreground" aria-hidden /></TableCell>
            </TableRow>;
          })}</TableBody>
        </Table>
        {data.totalPages > 1 && <div className="flex items-center justify-between gap-2 text-sm">
          <Button variant="outline" size="sm" disabled={busy || data.page <= 1} onClick={() => setQuery({ ...query, page: data.page - 1 })}>Previous</Button>
          <span>{data.page} of {data.totalPages}</span>
          <Button variant="outline" size="sm" disabled={busy || data.page >= data.totalPages} onClick={() => setQuery({ ...query, page: data.page + 1 })}>Next</Button>
        </div>}
      </>}
    </>}
  </div>;
}
