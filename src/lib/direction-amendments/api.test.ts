import { beforeEach, describe, expect, it, vi } from 'vitest';
const http=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}));
vi.mock('@/lib/api/client',()=>({xtaraApi:http}));
import { directionAmendmentApi as api } from './api';
import { DIRECTION_AMENDMENT_SCOPE as scope } from './contracts';
const id='da-12345678-1234-1234-1234-123456789abc';const hash='a'.repeat(64);
const a={id,scopeId:scope.scopeId,version:1,status:'draft',checksum:hash,changes:[],stagedBy:{provider:'firebase',uid:'user'},stagedAt:'2026-12-04T00:00:00Z',approvedBy:null,approvedAt:null,receipt:null,verification:{current:true,reason:null}};
beforeEach(()=>vi.resetAllMocks());
describe('independent amendment readback',()=>{
 it('binds every request to the current signed-in UID and GETs the saved stage',async()=>{
  http.post.mockResolvedValue(a);http.get.mockResolvedValue(a);
  expect(await api.stage('user',{scopeId:scope.scopeId,scopeChecksum:hash,idempotencyKey:'stage-0001'})).toEqual(a);
  expect(http.post.mock.calls[0][2]).toEqual({expectedUserId:'user'});expect(http.get).toHaveBeenCalledWith(expect.stringContaining(id),{expectedUserId:'user'});
 });
 it.each([{...a,version:2},{...a,checksum:'b'.repeat(64)},{...a,verification:{current:false,reason:'Changed'}}])('rejects stale, changed or mismatched GET state',async read=>{
  http.post.mockResolvedValue(a);http.get.mockResolvedValue(read);
  await expect(api.stage('user',{scopeId:scope.scopeId,scopeChecksum:hash,idempotencyKey:'stage-0001'})).rejects.toThrow(/readback/);
 });
 it('does not trust approval POST alone',async()=>{
  const approved={...a,version:2,status:'approved',approvedBy:{provider:'firebase',uid:'user'},approvedAt:'2026-12-04T00:00:00Z'};
  http.post.mockResolvedValue(approved);http.get.mockRejectedValue(Error('Transport interrupted'));
  await expect(api.mutate('user',id,{action:'approve',expectedVersion:1,checksum:hash,confirmed:true})).rejects.toThrow('Transport interrupted');
  expect(http.post).toHaveBeenCalledTimes(1);
 });
 it('rejects mutation status/version mismatch before GET',async()=>{
  http.post.mockResolvedValue(a);await expect(api.mutate('user',id,{action:'approve',expectedVersion:1,checksum:hash,confirmed:true})).rejects.toThrow(/receipt/);expect(http.get).not.toHaveBeenCalled();
 });
});
it('rejects altered saved metadata or diff even when an echoed checksum matches',async()=>{
 const change={collection:'dream_careers',id:'yoga-instructor',field:'futureDirectionIds',before:['travel-hospitality-sports-and-experiences'],after:['travel-hospitality-sports-and-experiences','health-and-wellbeing'],revision:1,liveVersionId:null,liveLock:null};
 const saved={...a,changes:[change]};http.post.mockResolvedValue(saved);http.get.mockResolvedValue({...saved,changes:[{...change,after:['travel-hospitality-sports-and-experiences','education-and-human-development']}]});
 await expect(api.stage('user',{scopeId:scope.scopeId,scopeChecksum:hash,idempotencyKey:'stage-0001'})).rejects.toThrow(/readback/);
 http.get.mockResolvedValue({...saved,stagedBy:{provider:'firebase',uid:'someone-else'}});
 await expect(api.stage('user',{scopeId:scope.scopeId,scopeChecksum:hash,idempotencyKey:'stage-0001'})).rejects.toThrow(/readback/);
});
it('checks the actual scope contents instead of trusting claimed hashes',async()=>{
 const altered=structuredClone(scope);altered.edges[0].careerId='returned-career';http.get.mockResolvedValue({scope:altered,scopeChecksum:hash,latestId:null,permissions:{stage:true,publish:true}});
 await expect(api.scope('user')).rejects.toThrow(/scope/);
});
it('stage → GET → approve → GET → apply → GET verifies each durable transition',async()=>{
 const change={collection:'dream_careers',id:'yoga-instructor',field:'futureDirectionIds',before:['travel-hospitality-sports-and-experiences'],after:['travel-hospitality-sports-and-experiences','health-and-wellbeing'],revision:1,liveVersionId:null,liveLock:null};
 const draft={...a,changes:[change]};const human={provider:'firebase',uid:'user'};
 const approved={...draft,version:2,status:'approved',approvedBy:human,approvedAt:a.stagedAt};
 const applied={...approved,version:3,status:'applied',receipt:{scopeId:scope.scopeId,reviewRef:scope.reviewRef,reviewSha256:scope.reviewSha256,edgeSetSha256:scope.edgeSetSha256,approvedVersion:2,checksum:hash,approvedBy:human,approvedAt:a.stagedAt,appliedBy:human,appliedAt:a.stagedAt,graphChecksum:hash,registryChecksum:hash,records:[{...change,beforeRevision:1,afterRevision:2,beforeLiveVersionId:null,baselineSnapshotVersionId:'dream_careers__yoga-instructor__v000001',liveVersionId:'dream_careers__yoga-instructor__v000002',liveLock:1,beforeLiveLock:null,beforeLiveChecksum:null,afterLiveChecksum:hash,beforeChecksum:hash,afterChecksum:hash,afterHead:{}}]}};
 http.post.mockResolvedValueOnce(draft).mockResolvedValueOnce(approved).mockResolvedValueOnce(applied);
 http.get.mockResolvedValueOnce(draft).mockResolvedValueOnce(approved).mockResolvedValueOnce(applied);
 const staged=await api.stage('user',{scopeId:scope.scopeId,scopeChecksum:hash,idempotencyKey:'stage-0001'});
 const accepted=await api.mutate('user',staged.id,{action:'approve',expectedVersion:staged.version,checksum:staged.checksum,confirmed:true});
 const result=await api.mutate('user',accepted.id,{action:'apply',expectedVersion:accepted.version,checksum:accepted.checksum,idempotencyKey:'apply-0001'});
 expect(result.status).toBe('applied');expect(http.post).toHaveBeenCalledTimes(3);expect(http.get).toHaveBeenCalledTimes(3);
 expect(http.post.mock.invocationCallOrder[0]).toBeLessThan(http.get.mock.invocationCallOrder[0]);expect(http.get.mock.invocationCallOrder[0]).toBeLessThan(http.post.mock.invocationCallOrder[1]);
});
