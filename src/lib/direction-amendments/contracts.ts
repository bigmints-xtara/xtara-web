import scope from './scope-v1.json';
export const DIRECTION_AMENDMENT_SCOPE = scope;
export type Principal = { provider: 'firebase'; uid: string };
export type Change = {
  collection: 'dream_careers' | 'future_directions'; id: string;
  field: 'futureDirectionIds' | 'roleIds'; before: string[]; after: string[];
  revision: number; liveVersionId: string | null; liveLock: number | null;
};
export type ReceiptRecord = Omit<Change, 'revision'> & {
  beforeRevision: number; afterRevision: number; beforeLiveVersionId: string | null;
  baselineSnapshotVersionId: string | null; beforeChecksum: string; afterChecksum: string;
  beforeLiveLock: number | null; beforeLiveChecksum: string | null; afterLiveChecksum: string;
  afterHead: Record<string, unknown>;
};
export type Amendment = {
  id: string; scopeId: string; version: number; status: 'draft' | 'approved' | 'applied' | 'discarded';
  checksum: string; changes: Change[]; stagedBy: Principal; stagedAt: string;
  approvedBy: Principal | null; approvedAt: string | null;
  verification: { current: boolean; reason: string | null };
  receipt: null | { scopeId: string; reviewRef: string; reviewSha256: string; edgeSetSha256: string;
    approvedVersion: number; checksum: string; approvedBy: Principal; approvedAt: string;
    appliedBy: Principal; appliedAt: string; graphChecksum: string; registryChecksum: string; records: ReceiptRecord[] };
};
export type ScopeResponse = {
  scope: typeof scope; scopeChecksum: string; latestId: string | null;
  permissions: { stage: boolean; publish: boolean };
};
export type StageCommand = { scopeId: string; scopeChecksum: string; idempotencyKey: string };
export type MutationCommand = { action: 'approve' | 'apply' | 'discard'; expectedVersion: number;
  checksum: string; confirmed?: true; idempotencyKey?: string };
export class AmendmentError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}
const sha = /^[a-f0-9]{64}$/;
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AmendmentError('Expected an object',400);
  return value as Record<string, unknown>;
}
function exact(o: Record<string,unknown>, keys: string[]) {
  if (Object.keys(o).some(k => !keys.includes(k)) || keys.some(k => !(k in o))) throw new AmendmentError('Unexpected or missing command fields',400);
}
function key(v: unknown) { return typeof v==='string' && /^[A-Za-z0-9._:-]{8,160}$/.test(v); }
export function parseStage(value: unknown): StageCommand {
  const o=object(value); exact(o,['scopeId','scopeChecksum','idempotencyKey']);
  if(o.scopeId!==scope.scopeId || typeof o.scopeChecksum!=='string' || !sha.test(o.scopeChecksum) || !key(o.idempotencyKey)) throw new AmendmentError('Exact scope and valid key required',400);
  return o as StageCommand;
}
export function parseMutation(value: unknown): MutationCommand {
  const o=object(value);
  if(!['approve','apply','discard'].includes(String(o.action))) throw new AmendmentError('Unknown action',400);
  exact(o,['action','expectedVersion','checksum',...(o.action==='approve'?['confirmed']:o.action==='apply'?['idempotencyKey']:[])]);
  if(!Number.isSafeInteger(o.expectedVersion) || Number(o.expectedVersion)<1 || typeof o.checksum!=='string' || !sha.test(o.checksum)
    || o.action==='approve' && o.confirmed!==true || o.action==='apply' && !key(o.idempotencyKey)) throw new AmendmentError('Exact saved version, checksum and confirmation required',400);
  return o as MutationCommand;
}
// Reject malformed persistence responses; never show mutation success from an unbound response.
export function parseAmendment(value: unknown): Amendment {
  const o=object(value);
  const principal=(p: unknown):boolean => !!p && typeof p==='object' && (p as Principal).provider==='firebase' && typeof (p as Principal).uid==='string' && (p as Principal).uid.length>0;
  const ids=(a:unknown):a is string[] => Array.isArray(a) && a.every(x=>typeof x==='string') && new Set(a).size===a.length;
  if(typeof o.id!=='string' || !/^da-[0-9a-f-]{36}$/.test(o.id) || o.scopeId!==scope.scopeId || !Number.isSafeInteger(o.version)
    || Number(o.version)<1 || !['draft','approved','applied','discarded'].includes(String(o.status)) || typeof o.checksum!=='string' || !sha.test(o.checksum)
    || !principal(o.stagedBy) || typeof o.stagedAt!=='string' || !Array.isArray(o.changes) || o.changes.length>26
    || !o.verification || typeof (o.verification as Amendment['verification']).current!=='boolean') throw new AmendmentError('Invalid amendment persistence response',503);
  const changes=o.changes as Change[];
  if(new Set(changes.map(c=>c.collection+'/'+c.id)).size!==changes.length) throw new AmendmentError('Duplicate amendment records',503);
  for(const c of changes) {
    if(!['dream_careers','future_directions'].includes(c.collection) || !scope.edges.some(e=>c.collection==='dream_careers'?e.careerId===c.id:e.directionId===c.id)
      || c.field!==(c.collection==='dream_careers'?'futureDirectionIds':'roleIds') || !ids(c.before) || !ids(c.after)
      || c.after.filter(id=>!c.before.includes(id)).some(id=>!scope.edges.some(e=>c.collection==='dream_careers'?e.careerId===c.id && e.directionId===id:e.directionId===c.id && e.careerId===id))
      || c.before.some(id=>!c.after.includes(id)) || c.collection==='dream_careers' && (c.before[0]!==c.after[0] || c.after.length>3)
      || !Number.isSafeInteger(c.revision) || c.revision<1) throw new AmendmentError('Invalid amendment change response',503);
  }
  if(o.status==='approved' || o.status==='applied') {
    if(!principal(o.approvedBy) || typeof o.approvedAt!=='string') throw new AmendmentError('Missing saved human approval',503);
  }
  if(o.status==='applied') {
    const r=o.receipt as Amendment['receipt'];
    if(!r || r.scopeId!==scope.scopeId || r.reviewRef!==scope.reviewRef || r.reviewSha256!==scope.reviewSha256 || r.edgeSetSha256!==scope.edgeSetSha256
      || r.checksum!==o.checksum || !principal(r.approvedBy) || !principal(r.appliedBy) || !sha.test(r.graphChecksum) || !sha.test(r.registryChecksum)
      || !Array.isArray(r.records) || r.records.length!==o.changes.length || r.records.some(c=>!sha.test(c.afterChecksum) || !sha.test(c.afterLiveChecksum) || !c.liveVersionId || c.liveLock!==1
        || !changes.some(d=>c.id===d.id && c.collection===d.collection && c.field===d.field && JSON.stringify(c.before)===JSON.stringify(d.before) && JSON.stringify(c.after)===JSON.stringify(d.after)))
      || new Set(r.records.map(c=>c.collection+'/'+c.id)).size!==r.records.length) throw new AmendmentError('Invalid applied receipt',503);
  } else if(o.receipt!==null) throw new AmendmentError('Unexpected receipt before apply',503);
  return o as Amendment;
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonicalJson((value as Record<string,unknown>)[k])).join(',') + '}';
  return JSON.stringify(value);
}
export function parseScope(value: unknown): ScopeResponse {
  const s=value as ScopeResponse;
  if (!s || canonicalJson(s.scope)!==canonicalJson(scope) || !/^[a-f0-9]{64}$/.test(s.scopeChecksum)
    || typeof s.permissions?.publish!=='boolean' || s.permissions.stage!==true
    || s.latestId!==null && (typeof s.latestId!=='string' || !/^da-[0-9a-f-]{36}$/.test(s.latestId))) throw new AmendmentError('Saved scope differs from immutable deployed scope',503);
  return s;
}
