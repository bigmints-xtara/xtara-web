'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChartNoAxesColumn, ChevronRight, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { adminGroups } from '@/lib/admin-sections';
import { xtaraApi } from '@/lib/api/client';

type Stats = {
  grandTotal: number;
  totalByCollection: Record<string, number>;
  collections: Array<{ total: number; byStatus: { published?: number; draft?: number; inReview?: number } }>;
  unavailableCollections?: Array<{ collection: string }>;
};

const workspaces = adminGroups.filter(group => !['Workspace', 'System'].includes(group.label));

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    xtaraApi.get<Stats>('/admin/content/stats')
      .then(value => { if (active) setStats(value); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  const partial = Boolean(stats?.unavailableCollections?.length);
  // The API counts status from the first 1,000 records per collection.
  const sampled = stats?.collections.some(collection => collection.total > 1000);
  const sum = (key: keyof Stats['collections'][number]['byStatus']) =>
    stats?.collections.reduce((total, collection) => total + (collection.byStatus[key] ?? 0), 0);

  return (
    <div className="mx-auto max-w-6xl space-y-7 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Content and guidance</h1>
        <Button asChild size="sm" variant="outline"><Link href="/admin/analytics"><ChartNoAxesColumn />Analytics</Link></Button>
      </div>
      {failed || partial ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background px-4 py-3 text-sm" role="alert">
          {partial ? 'Some collection counts are unavailable.' : 'Content totals are unavailable.'}
          <Button size="sm" variant="outline" onClick={() => {
            setFailed(false);
            setStats(null);
            setAttempt(value => value + 1);
          }}><RefreshCw />Try again</Button>
        </div>
      ) : stats ? (
        <dl aria-label="Content totals" className="grid grid-cols-2 gap-4 border-b pb-6 sm:grid-cols-4">
          {[
            ['Total content', stats.grandTotal],
            ...(!sampled ? [['Published', sum('published')], ['In review', sum('inReview')], ['Drafts', sum('draft')]] : []),
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : <p role="status" className="text-sm text-muted-foreground">Loading content totals…</p>}

      <div className="grid items-start gap-x-8 gap-y-6 md:grid-cols-2">
        {workspaces.map(group => (
          <section key={group.label} className={group.label === 'Guidance' ? 'md:col-start-2 md:row-span-2 md:row-start-1' : undefined}>
            <h2 className="mb-2 font-semibold">{group.label}</h2>
            <ul className="divide-y rounded-xl border bg-background">
              {group.items.map(({ name, href, icon: Icon, collection }) => {
                const count = collection ? stats?.totalByCollection[collection] : undefined;
                return (
                  <li key={href}>
                    <Link className="flex min-h-14 items-center gap-3 rounded-lg px-4 py-3 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" href={href}>
                      <Icon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="flex-1 font-medium">{name}</span>
                      {count !== undefined && <span className="text-xs tabular-nums text-muted-foreground">{count} {count === 1 ? 'record' : 'records'}</span>}
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
