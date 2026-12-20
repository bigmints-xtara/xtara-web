'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { xtaraApi } from '@/lib/api/client';
import { xtaraApiOperationPath } from '@/lib/api/generated/xtara-api-operations';

const titles = {
  lessons: 'Sparks', reads: 'Good reads', stories: 'Stories',
  games: 'Games', challenges: 'Challenges', discussion: 'Discussion',
};
const metrics = [['impression', 'Views'], ['start', 'Starts'], ['dismiss', 'Dismissals']] as const;
type Group = Record<typeof metrics[number][0], number> & { kind: keyof typeof titles };
type Report = { from: string; until: string; total: number; included: number; groups: Group[] };

export default function AdminAnalyticsPage() {
  const { user } = useAuth();
  const [days, setDays] = useState(7);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; report?: Report }>();
  const uid = user?.uid;
  const key = JSON.stringify([uid, days, attempt]);
  useEffect(() => {
    if (!uid) return;
    let active = true;
    const path = xtaraApiOperationPath('getAdminAnalytics') + '?days=' + days;
    xtaraApi.get<Report>(path, { expectedUserId: uid })
      .then(report => { if (active) setResult({ key, report }); })
      .catch(() => { if (active) setResult({ key }); });
    return () => { active = false; };
  }, [key, uid, days]);

  const report = result?.key === key ? result.report : undefined;
  const rows = report?.groups.filter(row => row.start + row.impression + row.dismiss > 0)
    .sort((a, b) => b.start - a.start || b.impression - a.impression) ?? [];
  const peak = Math.max(1, ...rows.map(row => row.start));
  const number = new Intl.NumberFormat('en');
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Recommendation activity</h1>
          <p className="mt-1 text-sm text-muted-foreground">How learners interact with recommendations.</p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Reporting period" className="flex gap-1 rounded-lg border bg-background p-1">
            {[7, 30].map(n => <Button key={n} size="sm" aria-pressed={days === n}
              variant={days === n ? 'secondary' : 'ghost'} onClick={() => setDays(n)}>{n} days</Button>)}
          </div>
          <Button aria-label="Refresh activity" size="icon" variant="ghost" onClick={() => setAttempt(attempt + 1)}><RefreshCw /></Button>
        </div>
      </header>
      {result?.key !== key ? <p role="status">Loading activity…</p> : !report ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-y py-4 text-sm">
          Activity is unavailable.<Button variant="outline" onClick={() => setAttempt(attempt + 1)}>Try again</Button>
        </div>
      ) : !rows.length ? <p role="status" className="border-y py-8 text-center text-sm">No recommendation activity in the last {days} days.</p> : (
        <>
          {report.included < report.total && <p role="status" className="text-sm font-medium">
            Showing the latest {number.format(report.included)} of {number.format(report.total)} events.
          </p>}
          <dl className="grid grid-cols-3 gap-2 border-y py-5">
            {metrics.map(([metric, label]) => <div key={metric}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{number.format(rows.reduce((n, row) => n + row[metric], 0))}</dd>
            </div>)}
          </dl>
          <Table className="w-full caption-top text-right text-xs tabular-nums sm:text-sm">
            <caption className="pb-4 text-left text-base font-semibold">By content type</caption>
            <TableHeader className="text-muted-foreground"><TableRow>
              <TableHead className="px-0 text-left font-medium" scope="col">Type</TableHead>
              {metrics.map(([metric, label]) => <TableHead className="px-1 text-right font-medium" scope="col" key={metric}>{label}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody className="divide-y">{rows.map(row => <TableRow key={row.kind}>
              <TableHead className="h-auto w-2/5 px-0 py-4 text-left font-medium text-foreground sm:text-sm" scope="row">{titles[row.kind]}
                <span className="mt-2 block h-1 rounded-full bg-muted" aria-hidden>
                  <span className="block h-full rounded-full bg-primary" style={{ width: (100 * row.start / peak) + '%' }} />
                </span>
              </TableHead>
              {metrics.map(([metric]) => <TableCell key={metric} className="px-1">{number.format(row[metric])}</TableCell>)}
            </TableRow>)}</TableBody>
          </Table>
          <p className="text-xs leading-5 text-muted-foreground">
            Bars compare starts. Counts include repeat interactions. Updated {new Date(report.until).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}.
          </p>
        </>
      )}
    </div>
  );
}
