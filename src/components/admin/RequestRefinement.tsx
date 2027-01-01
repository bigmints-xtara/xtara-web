import { useState } from 'react';
import { Dialog } from 'radix-ui';
import { Flag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { xtaraApi } from '@/lib/api/client';
import { endpoint, requests, stateLabels, type CareerCollection, type RequestItem } from '@/lib/career-refinement';
import { careerContentVersionsApi, type CareerContentVersion } from '@/lib/career-content-versions';

export default function RequestRefinement({ collection, recordId, title, active, userId, onRefresh, onQueued }: {
  collection: CareerCollection; recordId: string; title: string;
  userId?: string; onRefresh?: () => void;
  active: CareerContentVersion | null; onQueued: () => void;
}) {
  const [reopened, setReopened] = useState<CareerContentVersion>();
  const [open, setOpen] = useState(false);
  const [prior, setPrior] = useState<RequestItem>();
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const feedback = active?.status === 'inReview';
  const occupied = prior?.state === 'processing' || prior?.state === 'saving';
  const load = async () => {
    setBusy(true);
    setReady(false);
    setError('');
    try {
      const rows = await requests();
      setPrior(rows.find(row => row.versionId === active?.id));
      setReady(true);
    } catch { setError('Could not load requirements. Retry to check the saved request.'); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    const note = instructions.trim();
    if (!note || busy || occupied || !ready) return;
    setBusy(true);
    setError('');
    let target = reopened ?? active;
    try {
      if (!reopened && active?.status === 'approved') {
        if (!userId || !onRefresh) throw new Error();
        const draft = await careerContentVersionsApi.action(collection, recordId, active, 'return-to-draft', userId);
        if (draft.id !== active.id || draft.revision !== active.revision || draft.recordId !== recordId ||
            draft.collectionName !== collection || draft.status !== 'draft' || draft.lockVersion !== active.lockVersion + 1) throw new Error();
        target = draft;
        setReopened(draft);
      }
      const { item } = await xtaraApi.post<{ item: RequestItem }>(endpoint, {
        action: 'request', collection, recordId, instructions: note,
        versionId: target?.id ?? null, lockVersion: target?.lockVersion ?? null,
      }, { expectedUserId: userId });
      if (item?.state !== 'queued' || item.collection !== collection || item.recordId !== recordId ||
          (active && item.versionId !== active.id) || item.requirements.at(-1) !== note) throw new Error();
      setInstructions('');
      setOpen(false);
      onQueued();
    } catch {
      setError(target !== active ? 'Returned to draft. Could not confirm your request. Check the saved instructions before retrying.'
        : 'Could not confirm the request. Refresh this record before retrying.');
    }
    finally { setBusy(false); }
  };
  return <Dialog.Root open={open} onOpenChange={next => {
    if (busy) return;
    setOpen(next);
    if (next) void load();
    else if (reopened || (error && active?.status === 'approved')) onRefresh?.();
  }}>
    <Dialog.Trigger asChild>
      <Button type="button" variant="outline" className="hover:bg-muted hover:text-foreground dark:hover:bg-muted"><Flag />Ask for changes</Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-xl border bg-background p-5 shadow-lg">
        <Dialog.Title className="break-words text-lg font-semibold">{title}</Dialog.Title>
        <Dialog.Description className="text-sm text-muted-foreground">
          {!reopened && active?.status === 'approved' && 'Sending clears this approval and returns the version to draft. '}The published version stays unchanged.{feedback && ' This version will return to draft.'}
        </Dialog.Description>
        {busy && <p role="status">{ready ? 'Saving request…' : 'Checking queue…'}</p>}
        {ready && prior && <div className="space-y-2 rounded-lg bg-muted p-3 text-sm">
          <p className="font-medium">{stateLabels[prior.state]}{prior.tool && prior.state !== 'queued' ? ' · '+prior.tool : ''}</p>
          {prior.requirements.map((note, i) => <p key={i} className="whitespace-pre-wrap break-words">{note}</p>)}
          {prior.reason && <p className="break-words">{prior.reason}</p>}
        </div>}
        {ready && !occupied && <label className="block space-y-2 text-sm font-medium">
          <span>{feedback ? 'Feedback' : prior ? 'Additional instructions' : 'Instructions'}</span>
          <Textarea className="min-h-32 font-normal" value={instructions} maxLength={6000}
            onChange={e => setInstructions(e.target.value)} disabled={busy} placeholder="What should change, and what should stay the same?" />
        </label>}
        {error && <p role="alert" className="border-l-4 border-destructive pl-3 text-sm text-foreground">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Dialog.Close asChild><Button disabled={busy} variant="outline">{occupied ? 'Close' : 'Cancel'}</Button></Dialog.Close>
          {!ready && error && <Button onClick={load}>Retry</Button>}
          {ready && !occupied && <Button disabled={busy || !instructions.trim()} onClick={submit}>
            Send request
          </Button>}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
