'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { currentOverview, decideOverview, readOverview, type OverviewSnapshot, type ReviewFact } from '@/lib/career-overview-release';

const phase = { grades8To10: 'Grades 8–10', afterGrade10: 'After Grade 10', afterGrade12: 'After Grade 12' };

function scope(fact: ReviewFact) {
  switch (fact.kind) {
    case 'jobRole': return 'Work · ' + fact.stage.replaceAll('_', ' ');
    case 'study': return [phase[fact.phase], ...fact.gradeIds.map(id => id.replace('grade', 'Grade ')),
      fact.geography, fact.requirement].join(' · ');
    case 'qualitativePay': return [fact.geography, fact.experience, fact.population, fact.measure, fact.asOf].join(' · ');
  }
}

function entries(facts: ReviewFact[], live?: ReviewFact[]) {
  return facts.map(fact => {
    const prior = live?.find(item => item.id === fact.id);
    const change = !prior ? 'New' : JSON.stringify(prior) === JSON.stringify(fact) ? 'Unchanged' : 'Updated';
    return <article key={fact.id} className="space-y-2 border-t py-4">
      <p className="text-sm text-muted-foreground">{live && change + ' · '}{scope(fact)}</p>
      <h4 className="font-semibold">{fact.kind === 'qualitativePay' ? 'Earnings' : fact.title}</h4>
      <p>{fact.description}</p>
      {fact.sources.map((source, index) => <div key={index} className="text-sm">
        <a href={source.url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4">{source.label}</a>
        <p className="text-muted-foreground">{source.locator} · Checked {source.checkedOn}</p>
      </div>)}
      <p className="text-sm text-muted-foreground">{fact.editorialPath} · {fact.editorialReview}</p>
    </article>;
  });
}

type Props = { careerId: string; userId: string; mayPublish: boolean };

export default function OverviewReleaseReview({ careerId, userId, mayPublish }: Props) {
  const [snapshot, setSnapshot] = useState<OverviewSnapshot>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const running = useRef(false);
  const active = snapshot?.active;
  const live = snapshot?.live?.facts.facts ?? [];
  const removed = active ? live.filter(item => !active.facts.facts.some(candidate => candidate.id === item.id)) : [];
  async function run(action: 'load' | 'approve' | 'promote') {
    if (running.current || (action !== 'load' && (!mayPublish || !snapshot))) return;
    running.current = true;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const target = { careerId, userId };
      const result = action === 'load' || !snapshot ? await readOverview(target)
        : await decideOverview(target, snapshot, action, note);
      setSnapshot(result);
      setNote('');
      if (action === 'approve') setMessage('Approval recorded. Publication is a separate step.');
      if (action === 'promote') setMessage('English overview published. The live release matches the reviewed version.');
    } catch (reason) {
      setSnapshot(undefined);
      setNote('');
      setError((reason instanceof Error ? reason.message : 'Could not verify the overview.')
        + (action === 'load' ? '' : ' Check the latest state before trying again.'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return <Card className="gap-3 p-4 text-sm [overflow-wrap:anywhere]" aria-label="English overview release">
    <h2 className="text-lg font-semibold">English overview</h2>
    <p>Review Work, Earnings and study guidance for Explore. Publishing this overview leaves the career record and student guide unchanged.</p>
    <Button type="button" variant="outline" className="self-start" disabled={busy} onClick={() => void run('load')}>
      {busy ? 'Checking release…' : error ? 'Retry overview' : snapshot ? 'Refresh overview' : 'Review overview'}
    </Button>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {message && <p role="status">{message}</p>}
    {snapshot && <>
      {live.length > 0 ? <details>
        <summary className="cursor-pointer py-2 font-medium">Currently live ({live.length})</summary>
        {entries(live)}
      </details> : <p>No live overview entries.</p>}
      {!active ? <p>No overview is awaiting review or publication.</p> : <>
        <h3 className="font-semibold">{active.state === 'approved' ? 'Approved' : 'Draft'} · {active.facts.facts.length} entries</h3>
        <p className="text-muted-foreground">Career revision {active.canonical_revision} · Release {active.id} · Lock {active.lock_version}</p>
        {removed.length > 0 && <p role="alert">Publication removes {removed.length} live entries. Review the current list above.</p>}
        {entries(active.facts.facts, live)}
        {!currentOverview(snapshot) ? <p role="alert">This overview is empty or out of date. A new draft is required before publication.</p>
          : !mayPublish ? <p>A human Admin must approve and publish this release.</p>
          : active.state === 'draft' ? <>
            <label className="font-medium">Review rationale
              <Textarea className="mt-2" value={note} disabled={busy} maxLength={2000}
                placeholder="Explain which facts and sources you verified." onChange={event => setNote(event.target.value)} />
            </label>
            <Button type="button" className="self-start" disabled={busy || !note.trim()} onClick={() => void run('approve')}>Approve overview</Button>
          </> : <>
            <p>Review rationale · {active.review_note}</p>
            <p>Publishing replaces the live English overview with all entries above.</p>
            <Button type="button" className="self-start" disabled={busy} onClick={() => void run('promote')}>Publish English overview</Button>
          </>}
      </>}
    </>}
  </Card>;
}
