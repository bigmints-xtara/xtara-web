'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/context/AuthContext';
import { useTranslations } from '@/i18n/language-provider';
import { directionAmendmentApi as api } from '@/lib/direction-amendments/api';
import type { Amendment, MutationCommand, ScopeResponse } from '@/lib/direction-amendments/contracts';

type Pending={uid:string;id:string|null;command:MutationCommand|null;stageKey:string};
const label = (id: string) => id.replaceAll('-', ' ').replace(/^./, first => first.toUpperCase());
const newKey=()=>`direction-${crypto.randomUUID()}`;
export default function DirectionAmendmentPage() {
  const {user}=useAuth(); const uid=user?.uid; const {t, locale}=useTranslations();
  const text=(key:string)=>t(`directionAmendment.${key}`);
  const [scope,setScope]=useState<ScopeResponse|null>(null);const [saved,setSaved]=useState<Amendment|null>(null);
  const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);const [confirmed,setConfirmed]=useState(false);
  const [pending,setPending]=useState<Pending|null>(null);
  const queuedRefresh=useRef(false);const latestRefresh=useRef<(()=>Promise<void>)|null>(null);
  const inFlight=useRef(false);const currentUid=useRef(uid);currentUid.current=uid;
  const refresh=useCallback(async()=>{
    if(!uid)return;
    if(inFlight.current){queuedRefresh.current=true;return;}
    inFlight.current=true;setBusy(true);setError(null);
    try {
      const next=await api.scope(uid);const a=next.latestId?await api.read(uid,next.latestId):null;
      if(currentUid.current!==uid)return;
      setScope(next);setSaved(a);setConfirmed(false);
      // A fresh persisted view reconciles an uncertain command without replaying it.
      setPending(null);
    }catch(e){if(currentUid.current===uid)setError(e instanceof Error?e.message:'Readback failed');}
    finally{inFlight.current=false;setBusy(false);if(queuedRefresh.current){queuedRefresh.current=false;void latestRefresh.current?.();}}
  },[uid]);
  latestRefresh.current=refresh;
  useEffect(()=>{setScope(null);setSaved(null);setPending(null);setConfirmed(false);setError(null);void refresh();},[refresh]);
  async function execute(action:'stage'|'approve'|'apply'|'discard') {
    if(!uid || !scope || inFlight.current || pending || error)return;
    if(action!=='stage' && !saved)return;
    if((action==='approve' || action==='apply') && (!scope.permissions.publish || !confirmed || !saved?.verification.current))return;
    const command:MutationCommand|null=action==='stage'?null:{action,expectedVersion:saved!.version,checksum:saved!.checksum,
      ...(action==='approve'?{confirmed:true as const}:action==='apply'?{idempotencyKey:newKey()}:{})};
    const request:Pending={uid,id:saved?.id??null,command,stageKey:newKey()};
    inFlight.current=true;setBusy(true);setError(null);setPending(request);
    try {
      const a=command?await api.mutate(uid,request.id!,command):await api.stage(uid,{scopeId:scope.scope.scopeId,scopeChecksum:scope.scopeChecksum,idempotencyKey:request.stageKey});
      if(currentUid.current!==uid)return;
      setSaved(a);setScope({...scope,latestId:a.id});setPending(null);setConfirmed(false);
    }catch(e){if(currentUid.current===uid)setError(e instanceof Error?e.message:'Save failed');}
    finally{inFlight.current=false;setBusy(false);if(queuedRefresh.current){queuedRefresh.current=false;void latestRefresh.current?.();}}
  }
  const current=saved?.verification.current===true;
  return <div lang="en" className="mx-auto min-w-0 max-w-4xl space-y-5 p-4 [overflow-wrap:anywhere] sm:p-6 lg:p-8" aria-busy={busy}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold tracking-tight">{text('title')}</h1><Button variant="outline" onClick={()=>void refresh()} disabled={!uid||busy}>{text('refresh')}</Button></div>
    <p className="text-sm text-muted-foreground">{text('scope')}</p>
    {locale && locale !== 'en' && <p className="text-xs text-muted-foreground">{text('language')}</p>}
    {!uid?<p role="status">{text('signIn')}</p>:null}
    {busy?<p role="status">{text('loading')}</p>:null}
    {error?<div role="alert" className="rounded-md border border-destructive p-3 text-sm text-foreground break-words">{error}<p>{text('uncertain')}</p><Button variant="outline" disabled={busy} onClick={()=>void refresh()}>{text('refresh')}</Button></div>:null}
    {scope && <section className="space-y-4">
      <details key={saved?.status ?? 'initial'} open={!saved || saved.status === 'discarded'} className="rounded-xl border bg-background">
        <summary className="cursor-pointer px-4 py-3 font-medium">{text('accepted')} ({scope.scope.edges.length})</summary>
        <ul className="divide-y border-t text-sm">
          {scope.scope.edges.map(edge => <li className="px-4 py-3" key={edge.careerId + '/' + edge.directionId}>
            {label(edge.careerId)} → {label(edge.directionId)}
          </li>)}
        </ul>
        <p className="border-t p-4 text-xs text-muted-foreground">{text('review')} · {scope.scope.reviewRef}</p>
      </details>
      {(!saved || saved.status === 'discarded') && <Button disabled={busy || !!pending || !!error || !scope.permissions.stage}
        onClick={() => void execute('stage')}>{text('stage')}</Button>}
    </section>}
    {saved?<Card><CardHeader><CardTitle className="flex flex-wrap gap-2 items-center">{text('saved')} <Badge variant="outline">{text(saved.status)}</Badge></CardTitle></CardHeader><CardContent className="min-w-0 space-y-4">
      <details className="text-sm">
        <summary className="cursor-pointer">{text('version')} {saved.version}</summary>
        <p className="mt-2 text-muted-foreground">{text('checksum')}</p>
        <code className="break-all text-xs">{saved.checksum}</code>
      </details>
      <p role="status" className="text-sm">{saved.status==='discarded'?text('discarded'):current?text('verified'):text('stale')}</p>
      {saved.verification.reason?<p className="text-sm break-words">{saved.verification.reason}</p>:null}
      <ul className="divide-y border-y text-sm">{saved.changes.map(change => (
        <li key={change.collection + '/' + change.id} className="min-w-0 space-y-2 py-4">
          <p className="font-semibold">{label(change.id)}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><p className="text-xs text-muted-foreground">{text('before')}</p>
              {change.before.map(id => <p key={id}>{label(id)}</p>)}</div>
            <div><p className="text-xs text-muted-foreground">{text('after')}</p>
              {change.after.map(id => <p key={id} className={change.before.includes(id) ? '' : 'font-semibold'}>
                {!change.before.includes(id) && '+ '}{label(id)}
              </p>)}</div>
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">{text('revision')} {change.revision} · {change.id}</summary>
            <p>{text('live')} · {change.liveVersionId ?? text('unversioned')}</p>
            <p>{text('before')}</p><p>{change.before.join(', ')}</p>
            <p>{text('after')}</p><p>{change.after.join(', ')}</p>
          </details>
        </li>
      ))}</ul>
      {saved.status==='draft'||saved.status==='approved'?<div className="space-y-3">
        {scope?.permissions.publish?<label className="flex gap-2 items-start text-sm"><Input type="checkbox" checked={confirmed} disabled={busy||!!error||!!pending||!current} onChange={e=>setConfirmed(e.target.checked)}/><span>{text(saved.status==='draft'?'confirmApprove':'confirmApply')}</span></label>:<p>{text('publisherOnly')}</p>}
        <div className="flex flex-wrap gap-3 [&_button]:h-auto [&_button]:whitespace-normal"><Button disabled={busy||!!error||!!pending||!current||!confirmed||!scope?.permissions.publish} onClick={()=>void execute(saved.status==='draft'?'approve':'apply')}>{text(saved.status==='draft'?'approve':'apply')}</Button>
          <Button variant="outline" disabled={busy||!!error||!!pending||!confirmed} onClick={()=>setConfirmed(false)}>{text('cancel')}</Button>
          {(scope?.permissions.publish || saved.status==='draft'&&saved.stagedBy.uid===uid)?<Button variant="outline" disabled={busy||!!error||!!pending} onClick={()=>void execute('discard')}>{text('discard')}</Button>:null}</div>
      </div>:null}
      {saved.receipt?<div className="space-y-2 text-sm"><p>{text('receipt')}: {saved.receipt.records.length}</p><ul>{saved.receipt.records.map(r=><li className="break-all" key={`${r.collection}/${r.id}`}>{r.id}: {r.beforeRevision} → {r.afterRevision}; {r.liveVersionId} ({r.liveLock})</li>)}</ul></div>:null}
    </CardContent></Card>:null}
  </div>;
}
