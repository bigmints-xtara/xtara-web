'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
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
    const state = job && job.recordId === version.recordId && version.status === 'draft' && job.state !== 'inReview'
      ? (job.state === 'queued' ? 'Queued' : stateLabels[job.state]) : revisionLabels[version.status];
    return [version.recordId, 'v' + version.revision + ' · ' + state];
  }));
}

export default function GuidanceTable({ collection }: { collection: CareerCollection }) {
  const { user } = useAuth();
  const directions = collection === 'future_directions';
  const title = directions ? 'Career directions' : 'Dream careers';
  const base = directions ? '/admin/future-directions' : '/admin/dream-careers';
  const [query, setQuery] = useAdminTableQuery({
    page: 1, pageSize: 20, search: '', filters: {}, sort: { field: 'title', direction: 'asc' },
  }, { sortFields: ['title'] }, base);
  const [attempt, setAttempt] = useState(0);
  const [list, setList] = useState<{ key: string; data?: AdminTableResult<GuidanceRecord> }>();
  const [work, setWork] = useState<{ key: string; data?: Map<string, string> }>();
  const workKey = JSON.stringify([user?.uid, collection, attempt]);
  const key = JSON.stringify([workKey, query]);
  const data = list?.key === key ? list.data : undefined;
  const revisions = work?.key === workKey ? work.data : undefined;
  const retry = () => setAttempt(value => value + 1);
  const status = query.filters.status?.[0] ?? '';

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
    <div className="grid grid-cols-[minmax(0,1fr)_8.25rem] gap-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
      <div className="relative min-w-0">
        <Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
        <Input type="search" className="h-10 pl-9" aria-label={'Search ' + title.toLowerCase()} placeholder="Search"
          value={query.search} onChange={event => setQuery({ ...query, page: 1, search: event.target.value })} />
      </div>
      <NativeSelect className="w-full px-2 text-sm" aria-label="Publication status" value={status}
        onChange={event => setQuery({ ...query, page: 1, filters: event.target.value ? { status: [event.target.value] } : {} })}>
        <option value="">All statuses</option>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </NativeSelect>
    </div>
    {list?.key !== key ? <p role="status">Loading {title.toLowerCase()}…</p> : !data ?
      <p role="alert">Could not load {title.toLowerCase()}. <Button variant="outline" onClick={retry}>Try again</Button></p> :
      !data.items.length ? <div className="space-y-3 border-t py-10 text-center text-sm">
        <p role="status">{query.search || status || query.page > 1 ? 'No matching records.' : 'No records yet.'}</p>
        {(query.search || status || query.page > 1) && <Button variant="outline" onClick={() => setQuery({ ...query, page: 1, search: '', filters: {} })}>Reset filters</Button>}
      </div> : <>
        {work?.key === workKey && !revisions && <p role="alert" className="text-sm">Revision status unavailable. <Button variant="outline" size="sm" onClick={retry}>Retry</Button></p>}
        <Table aria-label={title} className="table-fixed border-y">
          <TableHeader><TableRow>
            <TableHead className="pl-1">{directions ? 'Direction' : 'Career'}</TableHead>
            <TableHead className="w-28 px-1 sm:w-32">Status</TableHead>
            <TableHead className="hidden w-44 px-1 md:table-cell">Version</TableHead>
            <TableHead className="hidden w-40 px-1 sm:table-cell">Languages</TableHead>
            <TableHead className="w-5 px-0"><span className="sr-only">Open</span></TableHead>
          </TableRow></TableHeader>
          <TableBody>{data.items.map(row => {
            const state = row.deletedAt || row.status === 'retired' ? 'archived' : row.status;
            const version = revisions?.get(row.id) ?? (revisions ? 'v' + (row.versionControl?.revision ?? row.version) : '—');
            const mapped = <span className="flex flex-wrap gap-x-2 text-xs">
              {locales.map(locale => {
                const coverage = summaryState(row, locale);
                const description = languages[locale] + ' title and summary: ' + coverage;
                return <span key={locale} title={description} className={cn('font-medium', coverage !== 'Mapped' && 'text-muted-foreground', coverage === 'Missing' && 'line-through', coverage === 'Partial' && 'underline decoration-dotted')}>
                  <span aria-hidden>{locale.toUpperCase()}</span><span className="sr-only">{description}</span>
                </span>;
              })}
            </span>;
            return <TableRow key={row.id} className="group relative focus-within:bg-muted/60">
              <TableCell className="py-3 pl-1 pr-2">
                <Link className="font-medium [overflow-wrap:anywhere] after:absolute after:inset-0 focus-visible:underline group-hover:underline underline-offset-4"
                  href={base + '/' + encodeURIComponent(row.id)}>{row.translations?.en?.title || row.slug || row.id}</Link>
                <div className="mt-1 sm:hidden">{mapped}</div>
              </TableCell>
              <TableCell className="px-1">
                <span className="inline-flex items-center gap-2 text-sm"><span aria-hidden className={cn('size-1.5 rounded-full bg-muted-foreground', state === 'published' && 'bg-emerald-600 dark:bg-emerald-400', state === 'inReview' && 'bg-amber-500')} />{statuses[state] ?? state}</span>
                <div className="text-xs text-muted-foreground md:hidden">{version}</div>
              </TableCell>
              <TableCell className="hidden px-1 text-sm text-muted-foreground md:table-cell">{version}</TableCell>
              <TableCell className="hidden px-1 sm:table-cell">{mapped}</TableCell>
              <TableCell className="px-0"><ChevronRight className="size-4 text-muted-foreground" aria-hidden /></TableCell>
            </TableRow>;
          })}</TableBody>
        </Table>
        {data.totalPages > 1 && <div className="flex items-center justify-between gap-2 text-sm">
          <Button variant="outline" size="sm" disabled={data.page <= 1} onClick={() => setQuery({ ...query, page: data.page - 1 })}>Previous</Button>
          <span>{data.page} of {data.totalPages}</span>
          <Button variant="outline" size="sm" disabled={data.page >= data.totalPages} onClick={() => setQuery({ ...query, page: data.page + 1 })}>Next</Button>
        </div>}
      </>}
  </div>;
}
