// Shared by the local connector and the signed-in Admin client. No publish operations.
const check=(ok,message)=>{ if (!ok) throw Error(message); };
const verified=r=>r?.status==='published' && r.published===true;
const grades=['grade8','grade9','grade10','grade11','grade12'];
const stableId=id=>typeof id==='string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id);
const canonical=value=>JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
const same=(a,b)=>canonical(a)===canonical(b);
export async function hash(value) {
  const bytes=new TextEncoder().encode(typeof value==='string'?value:canonical(value));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
const ignored = new Set(['id','slug','status','_revision','published','draft','inReview','version',
  'versionControl','createdAt','updatedAt','publishedAt','review']);
const body = r => Object.fromEntries(Object.entries(r).filter(([k]) => !ignored.has(k)));
const exact = (a,b) => same(body(a),body(b));
const recordPath = (type,id) => '/admin/content/' + type + '/' + id;
const sourcePath = '/admin/content/career_sources';
const collection = kind => kind === 'direction' ? 'future_directions' : 'dream_careers';
const positive = n => Number.isSafeInteger(n) && n>0;
export function reviewLink(kind,id) {
  return 'https://xtara.ai/admin/' + (kind==='direction'?'future-directions':'dream-careers') + '/' + id;
}

function validVersion(v,type,id) {
  return v?.collectionName===type && v.recordId===id && positive(v.revision) && positive(v.lockVersion) &&
    v.id===type+'__'+id+'__v'+String(v.revision).padStart(6,'0');
}
function historyCheck({live,active},type,base) {
  const liveId = base.versionControl?.liveVersionId;
  if (!live) check(live===null && !liveId && active===null,'Missing version history');
  else check(validVersion(live,type,base.id) && live.status==='live' && exact(live.content,base) &&
    (liveId ? live.id===liveId : live.revision===base.version),'Live version changed');
  if (active!==null) check(validVersion(active,type,base.id) && active.basedOnVersionId===live?.id &&
    ['draft','inReview','approved'].includes(active.status),'Unexpected saved revision');
}

function checkSource(row,expected) {
  check(row?.id===expected.id && (!expected.url || row.url===expected.url) &&
    (verified(row) && row.review?.reviewedBy && row.review?.reviewedAt && row.lastVerifiedAt ||
    expected.url && ['inReview','draft'].includes(row.status) && !row.published &&
    row.label===expected.label && row.organization===expected.organization && Date.parse(row.lastVerifiedAt)===Date.parse(expected.lastVerifiedAt)),
    'Reconcile source '+expected.id);
}

// Every change goes through these four editor operations. An uncertain response
// is followed by a fresh read, never a second mutation.
async function mutate(call,path,method,payload,readback) {
  let result;
  try { result=await call(path,method,payload); }
  catch (error) {
    if (error.status) throw error;
    try { return await readback(); }
    catch { throw Error('Unconfirmed write at '+path+'. Reconcile saved state before continuing.'); }
  }
  return readback(result);
}

export async function submitPrepared(item,{call,prepare,actor,journal,preview=false}) {
  const {kind,id}=item;
  check(['guide','direction'].includes(kind) && stableId(id) && actor,'Invalid assignment or editor');
  const type=collection(kind), path=recordPath(type,id), versions=path+'/versions';
  const link=reviewLink(kind,id);
  const base=await call(path);
  check(verified(base) && base.id===id,'Unpublished or mismatched record');
  const snapshot=async()=>{
    const h=await call(versions);
    historyCheck(h,type,base);
    check(same(base,await call(path)),'Canonical record changed during refinement');
    return h;
  };
  const initial=await snapshot();
  const key=await hash({kind,id,base,actor});
  const previous=journal.read(key);
  if (initial.active && (!previous || previous.versionId!==initial.active.id ||
      initial.active.status!=='draft' || initial.active.createdBy!==actor || initial.active.submittedAt)) {
    return {id,kind,state:'pending',status:initial.active.status,versionId:initial.active.id,link};
  }
  if (kind==='guide' && base.studentGuide) return {id,kind,state:'already-live'};
  if (kind==='direction' && grades.every(g=>Array.isArray(base.gradeGuidance?.en?.[g]) &&
      base.gradeGuidance.en[g].some(t=>typeof t==='string' && t.trim()))) {
    return {id,kind,state:'already-live'};
  }
  const prepared=await prepare(base,previous);
  if(prepared.state==='deferred') return prepared;
  const {candidate,sources,proposal}=prepared;
  const fingerprint=await hash(candidate);
  if (previous) check(previous.fingerprint===fingerprint,'Saved intent no longer matches the candidate');
  if (preview) return {id,kind,state:'preview',candidate,sources};
  const dependencies=[];
  // Check every dependency and the current revision before the first write.
  const registry=new Map();
  for (const source of sources) {
    const row=await call(sourcePath+'/'+source.id);
    if (row) checkSource(row,source);
    else check(source.url,'Registry authority missing '+source.id);
    registry.set(source.id,row);
  }
  check(same(initial.active,(await snapshot()).active),'Revision changed during refinement');
  for (const source of sources) {
    const read=()=>call(sourcePath+'/'+source.id);
    let row=registry.get(source.id);
    if (!row) {
      row=await mutate(call,sourcePath,'POST',source,async result=>{
        const saved=await read();
        check(!result || result.id===source.id,'Unexpected registry ID');
        checkSource(saved,source);
        return saved;
      });
    }
    checkSource(row,source);
    if (!verified(row)) dependencies.push('https://xtara.ai/admin/career-sources/'+row.id);
  }
  let {active}=await snapshot();
  if (!active) {
    check(!previous,'Previous revision no longer active. Reconcile before replacing it.');
    active=await mutate(call,versions,'POST',{},async result=>{
      const {active:saved}=await snapshot();
      check(result && saved && saved.id===result.id && saved.lockVersion===1 &&
        saved.status==='draft' && saved.createdBy===actor && exact(saved.content,base),'Unowned draft. Inspect '+link);
      return saved;
    });
    journal.save(key,{fingerprint,proposal,versionId:active.id});
  } else check(previous?.versionId===active.id && active.createdBy===actor && !active.submittedAt &&
    active.status==='draft','Another editor started this revision');
  const versionId=active.id, endpoint=versions+'/'+versionId;
  const confirm=async (result,status,lockVersion)=>{
    const {active:saved}=await snapshot();
    check(saved?.id===versionId && saved.lockVersion===lockVersion && saved.status===status &&
      exact(saved.content,candidate) && (!result || result.id===saved.id && result.lockVersion===lockVersion &&
        result.status===status && exact(result.content,saved.content)), 'Saved revision mismatch. Inspect '+link);
    return saved;
  };
  if (!exact(active.content,candidate)) {
    check(active.lockVersion===1 && exact(active.content,base),'Existing edits need reconciliation');
    const content={...candidate,status:'draft',published:false,draft:true,inReview:false,review:{}};
    delete content.versionControl;
    active=await mutate(call,endpoint,'PATCH',{lockVersion:1,content},r=>confirm(r,'draft',2));
  }
  check(active.lockVersion===2 && !active.submittedAt,'Modified or returned draft');
  const review=await mutate(call,endpoint+'/submit','POST',{lockVersion:active.lockVersion},r=>confirm(r,'inReview',3));
  check(review.submittedBy===actor && review.submittedAt,'Missing submission receipt');
  return {id,kind,state:'inReview',versionId,lockVersion:review.lockVersion,fingerprint,link,dependencies};
}

// Only the editable additions travel to Admin. Reconstruct the save from its
// own current record so a file can never replace translations or scoring.
export async function packetFor(item,base,{candidate,sources}) {
  const fields=item.kind==='guide'
    ? ['studentGuide','courseQueries','regulation','skillIds','sourceIds']
    : ['skillIds'];
  const changes=Object.fromEntries(fields.map(k=>[k,candidate[k]]));
  if(item.kind==='direction') changes.activities=candidate.gradeGuidance.en;
  const packet={format:'xtara-career-1',kind:item.kind,id:item.id,revision:base.version,
    baseHash:await hash(body(base)),changes,sources};
  const result=await expand(packet,base);
  check(exact(candidate,result.candidate),'Unexpected changes outside the refinement');
  return packet;
}
export async function expand(packet,base) {
  const {kind,id,changes,sources}=packet;
  check(packet.format==='xtara-career-1' && stableId(id) && base.id===id && verified(base) &&
    ['guide','direction'].includes(kind) && packet.revision===base.version &&
    packet.baseHash===await hash(body(base)),'Record changed. Refresh the local proposal.');
  check(Array.isArray(sources) && sources.length>0 && sources.length<=30 &&
    new Set(sources.map(s=>s.id)).size===sources.length,'Invalid source list');
  const refs=sources.map(s=>s.id);
  for(const s of sources) {
    check(stableId(s.id),'Invalid reference');
    if(!s.url) {check(Object.keys(s).length===1,'Invalid registry reference');continue;}
    const url=new URL(s.url);
    check(s.id==='catalogue-source-'+await hash(s.url) && url.protocol==='https:' && !url.username && !url.password &&
      s.recordType==='career_source' && s.status==='draft' && s.version===1 && s.schemaVersion===1 &&
      typeof s.label==='string' && s.label.trim() && typeof s.organization==='string' && s.organization.trim() &&
      same(s.review,{}) && Date.parse(s.lastVerifiedAt)<=Date.now() && Object.keys(s).length===10,'Invalid source draft');
  }
  const candidate=structuredClone(base);
  const ids=list=>Array.isArray(list) && list.every(stableId);
  check(ids(changes.skillIds) && changes.skillIds.length && base.skillIds.every(x=>changes.skillIds.includes(x)),
    'Invalid skills');
  candidate.skillIds=changes.skillIds;
  if(kind==='direction') {
    check(base.recordType==='future_direction' && refs.length===1 && Object.keys(changes).length===2 &&
      grades.every(g=>Array.isArray(changes.activities[g]) && changes.activities[g].length===1 &&
        typeof changes.activities[g][0]==='string' && changes.activities[g][0].trim() &&
        changes.activities[g][0].length<=2000 && (!base.gradeGuidance.en[g]?.length ||
          same(base.gradeGuidance.en[g],changes.activities[g]))) &&
      Object.keys(changes.activities).length===5,'Invalid grade activities');
    candidate.gradeGuidance.en=changes.activities;
  } else {
    const {studentGuide,courseQueries,sourceIds,regulation}=changes;
    check(base.recordType==='career_role' && !base.studentGuide && Object.keys(changes).length===5 &&
      /^xtara-catalog:[a-f0-9]{40}:[a-f0-9]{64}$/.test(studentGuide.provenance.sourceVersion) &&
      ids(sourceIds) && base.sourceIds.every(x=>sourceIds.includes(x)) &&
      Array.isArray(courseQueries) && (base.courseQueries??[]).every(x=>courseQueries.includes(x)) &&
      (!base.regulation || same(base.regulation,regulation)) && ids(regulation.authoritySourceIds) &&
      ['regulated','education-regulated','requirements-vary','not-role-regulated'].includes(regulation.status),
      'Invalid guide additions');
    Object.assign(candidate,{studentGuide,courseQueries,sourceIds,regulation,
      regulated:['regulated','education-regulated'].includes(regulation.status)});
    const expected=new Set([...sourceIds,...base.provenance.sourceIds,...regulation.authoritySourceIds]);
    check(expected.size===refs.length && refs.every(x=>expected.has(x)),'Unrelated registry records');
  }
  candidate.provenance.sourceIds=[...new Set([...base.provenance.sourceIds,...(kind==='guide'?changes.sourceIds:refs)])];
  return {candidate,sources};
}
