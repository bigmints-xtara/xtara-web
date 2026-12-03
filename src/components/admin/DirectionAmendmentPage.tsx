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
const newKey=()=>`direction-${crypto.randomUUID()}`;
export default function DirectionAmendmentPage() {
  const {user}=useAuth(); const uid=user?.uid; const {t}=useTranslations();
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
    if(!uid || !scope || inFlight.current || pending)return;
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
  return <div lang="en" className="space-y-6 min-w-0" aria-busy={busy}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold">{text('title')}</h1><Button variant="outline" onClick={()=>void refresh()} disabled={!uid||busy}>{text('refresh')}</Button></div>
    <p className="text-sm text-muted-foreground">{text('scope')}</p><p className="text-sm text-muted-foreground">{text('language')}</p>
    {!uid?<p role="status">{text('signIn')}</p>:null}
    {busy?<p role="status">{text('loading')}</p>:null}
    {error?<div role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive break-words">{error}<p>{text('uncertain')}</p><Button variant="outline" disabled={busy} onClick={()=>void refresh()}>{text('refresh')}</Button></div>:null}
    {scope?<Card><CardHeader><CardTitle>{text('accepted')}</CardTitle></CardHeader><CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground break-all">{text('review')}: {scope.scope.reviewRef}</p>
      <ul className="space-y-2 text-sm">{scope.scope.edges.map(e=><li className="break-words" key={`${e.careerId}/${e.directionId}`}>{e.careerId} → {e.directionId}</li>)}</ul>
      {!saved||saved.status==='discarded'?<Button disabled={busy||!!pending||!scope.permissions.stage} onClick={()=>void execute('stage')}>{text('stage')}</Button>:null}
    </CardContent></Card>:null}
    {saved?<Card><CardHeader><CardTitle className="flex flex-wrap gap-2 items-center">{text('saved')} <Badge variant="outline">{text(saved.status)}</Badge></CardTitle></CardHeader><CardContent className="space-y-4 min-w-0">
      <dl className="grid gap-2 text-sm"><div><dt>{text('version')}</dt><dd>{saved.version}</dd></div><div><dt>{text('checksum')}</dt><dd className="break-all font-mono">{saved.checksum}</dd></div></dl>
      <p role="status" className="text-sm">{saved.status==='discarded'?text('discarded'):current?text('verified'):text('stale')}</p>
      {saved.verification.reason?<p className="text-sm break-words">{saved.verification.reason}</p>:null}
      <ul className="space-y-4 text-sm">{saved.changes.map(c=><li key={`${c.collection}/${c.id}`} className="rounded-md border p-3 min-w-0"><p className="font-medium break-words">{c.id}</p><p className="text-muted-foreground">{text('before')}</p><p className="break-words">{c.before.join(', ')}</p><p className="text-muted-foreground">{text('after')}</p><p className="break-words">{c.after.join(', ')}</p><p>{text('revision')}: {c.revision} · {text('live')}: <span className="break-all">{c.liveVersionId??text('unversioned')}</span></p></li>)}</ul>
      {saved.status==='draft'||saved.status==='approved'?<div className="space-y-3">
        {scope?.permissions.publish?<label className="flex gap-2 items-start text-sm"><Input type="checkbox" checked={confirmed} disabled={busy||!!pending||!current} onChange={e=>setConfirmed(e.target.checked)}/><span>{text(saved.status==='draft'?'confirmApprove':'confirmApply')}</span></label>:<p>{text('publisherOnly')}</p>}
        <div className="flex flex-wrap gap-3"><Button disabled={busy||!!pending||!current||!confirmed||!scope?.permissions.publish} onClick={()=>void execute(saved.status==='draft'?'approve':'apply')}>{text(saved.status==='draft'?'approve':'apply')}</Button>
          <Button variant="outline" disabled={busy||!!pending||!confirmed} onClick={()=>setConfirmed(false)}>{text('cancel')}</Button>
          {(scope?.permissions.publish || saved.status==='draft'&&saved.stagedBy.uid===uid)?<Button variant="outline" disabled={busy||!!pending} onClick={()=>void execute('discard')}>{text('discard')}</Button>:null}</div>
      </div>:null}
      {saved.receipt?<div className="space-y-2 text-sm"><p>{text('receipt')}: {saved.receipt.records.length}</p><ul>{saved.receipt.records.map(r=><li className="break-all" key={`${r.collection}/${r.id}`}>{r.id}: {r.beforeRevision} → {r.afterRevision}; {r.liveVersionId} ({r.liveLock})</li>)}</ul></div>:null}
    </CardContent></Card>:null}
  </div>;
}
