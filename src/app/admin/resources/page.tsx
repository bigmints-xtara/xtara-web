'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { xtaraApi } from '@/lib/api/client';
import { xtaraApiOperationPath } from '@/lib/api/generated/xtara-api-operations';
import { AdminService } from '@/lib/services/adminService';
import { curatedDreamCareersConfig } from '@/lib/admin/configs/curatedDreamCareersConfig';
import { careerSourcesConfig } from '@/lib/admin/configs/careerSourcesConfig';
import { goodReadsConfig } from '@/lib/admin/configs/goodReadsConfig';
import type { AdminTableQuery } from '@/lib/admin-table';
import type { AdminConfig, AdminEntity } from '@/types/admin';

const tabs = ['Career guides', 'Sources', 'Good reads'] as const;
type Tab = typeof tabs[number];
type Entry = { id: string; title: string; subtitle: string; href?: string };
type Resource = { id: string; title: string; url: string; providerName: string; cost: string; status: string };
type Inventory = { careerId: string; items: Resource[]; invalidIds: string[]; truncated: boolean };
type Results = { entries: Entry[]; pages: number; total: number; notice?: string };

async function records<T extends AdminEntity>(config: AdminConfig<T>, query: AdminTableQuery, path?: string): Promise<Results> {
  const data = await new AdminService(config).getTable(query);
  return {
    total: data.total, pages: data.totalPages,
    entries: data.items.map(item => ({
      id: item.id, title: config.getTitle(item),
      subtitle: [config.getDomain(item)?.replaceAll('-', ' '), config.getStatus(item)].filter(Boolean).join(' · ').replace('inReview', 'in review'),
      href: path ? '/admin/' + path + '/' + encodeURIComponent(item.id) : undefined,
    })),
  };
}

async function load(tab: Tab, search: string, page: number, uid: string, careerId?: string): Promise<Results> {
  const query: AdminTableQuery = { page, pageSize: 10, search: search.trim(), sort: { field: 'title', direction: 'asc' }, filters: {} };
  if (tab === 'Sources') return records(careerSourcesConfig, query, 'career-sources');
  if (tab === 'Good reads') return records(goodReadsConfig, query, 'good-reads');
  if (!careerId) return records(curatedDreamCareersConfig, query);

  const params = new URLSearchParams({ kind: 'learning-resources', careerId, limit: '50' });
  const data = await xtaraApi.get<Inventory>(xtaraApiOperationPath('getAdminCareerGuideLookups') + '?' + params, { expectedUserId: uid });
  if (data.careerId !== careerId) throw new Error('Mismatched career');
  const entries = data.items.map(item => {
    const url = new URL(item.url);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid resource link');
    return {
      id: item.id, title: item.title, href: url.href,
      subtitle: [item.providerName, item.cost, item.status === 'inReview' ? 'in review' : item.status].join(' · '),
    };
  });
  return {
    entries, pages: 1, total: entries.length,
    notice: [data.truncated && 'Only the first 50 records were checked.',
      data.invalidIds.length > 0 && 'Some links could not be verified and are hidden.'].filter(Boolean).join(' '),
  };
}

export default function AdminResourcesPage() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [tab, setTab] = useState<Tab>('Career guides');
  const [career, setCareer] = useState<Entry>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Results }>();
  const key = JSON.stringify([uid, tab, career?.id, search, page, attempt]);
  const data = result?.key === key ? result.data : undefined;

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const timer = setTimeout(() => {
      load(tab, search, page, uid, career?.id)
        .then(value => { if (active) setResult({ key, data: value }); })
        .catch(() => { if (active) setResult({ key }); });
    }, search && !career ? 220 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [key, tab, search, page, uid, career]);

  const placeholder = tab === 'Career guides' ? 'Find a career' : 'Search ' + tab.toLowerCase();
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Resources</h1>
      <div className="flex flex-wrap gap-1 border-b" role="group" aria-label="Resource type">
        {tabs.map(name => <Button key={name} size="sm" variant="ghost" aria-pressed={tab === name}
          className="rounded-none border-b-2 border-transparent px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground aria-pressed:border-primary aria-pressed:text-foreground sm:px-4 sm:text-sm"
          onClick={() => { setTab(name); setCareer(undefined); setSearch(''); setPage(1); }}>{name}</Button>)}
      </div>
      {career ? (
        <div className="space-y-3">
          <Button variant="ghost" size="sm" onClick={() => setCareer(undefined)}><ArrowLeft />All careers</Button>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{career.title}</h2>
            <Button asChild variant="outline" size="sm"><Link href={'/admin/dream-careers/' + encodeURIComponent(career.id)}>Open guide</Link></Button>
          </div>
          <p className="text-sm text-muted-foreground">Linked learning resources, including unpublished records.</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Input type="search" className="min-w-0 flex-[1_1_12rem]" aria-label={placeholder}
            placeholder={placeholder} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
          {tab !== 'Career guides' && <Button asChild><Link href={tab === 'Sources' ? '/admin/career-sources/new' : '/admin/good-reads/new'}>
            <Plus />{tab === 'Sources' ? 'New source' : 'New good read'}
          </Link></Button>}
        </div>
      )}
      {result?.key !== key ? <p role="status" className="text-sm">Loading…</p> : !data ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-y py-4 text-sm">
          Could not load {career ? 'learning resources' : tab.toLowerCase()}.
          <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>Try again</Button>
        </div>
      ) : (
        <>
          {data.notice && <p role="status" className="text-sm text-muted-foreground">{data.notice}</p>}
          {!data.entries.length ? <div className="space-y-3 py-6 text-center text-sm">
            <p role="status">{career ? 'No learning links to show.' : search ? 'No matches found.' : 'No records yet.'}</p>
            {search && !career && <Button variant="outline" onClick={() => { setPage(1); setSearch(''); }}>Clear search</Button>}
          </div> : <ul className="divide-y rounded-xl border bg-background">
            {data.entries.map(entry => {
              const row = <>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="block font-medium">{entry.title}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{entry.subtitle}</span>
                </span>
                {career ? <ArrowUpRight aria-label="Opens in a new tab" /> : <ChevronRight />}
              </>;
              return <li key={entry.id}>
                <Button variant="ghost" className="h-auto w-full whitespace-normal px-4 py-3 text-left hover:bg-muted hover:text-foreground" asChild={!!entry.href}
                  onClick={entry.href ? undefined : () => setCareer(entry)}>
                  {entry.href ? career ? <a href={entry.href} target="_blank" rel="noopener noreferrer">{row}</a>
                    : <Link href={entry.href}>{row}</Link> : row}
                </Button>
              </li>;
            })}
          </ul>}
          {data.pages > 1 && <div className="flex items-center justify-between gap-2 text-sm">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span>{page} of {data.pages}</span>
            <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>}
        </>
      )}
    </div>
  );
}
