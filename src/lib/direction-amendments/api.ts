import { xtaraApi } from '@/lib/api/client';
import { parseAmendment, parseScope, canonicalJson, type Amendment, type MutationCommand, type ScopeResponse, type StageCommand } from './contracts';
const base='/api/v1/admin/career-catalog/relationship-amendments';
export const directionAmendmentApi={
  async scope(uid:string):Promise<ScopeResponse> {
    const s=await xtaraApi.get<ScopeResponse>(base,{expectedUserId:uid});
    return parseScope(s);
  },
  async read(uid:string,id:string):Promise<Amendment> {
    const a=parseAmendment(await xtaraApi.get(`${base}/${encodeURIComponent(id)}`,{expectedUserId:uid}));
    if(a.id!==id) throw new Error('Amendment readback identity mismatch');
    return a;
  },
  async stage(uid:string,command:StageCommand):Promise<Amendment> {
    const a=parseAmendment(await xtaraApi.post(base,command,{expectedUserId:uid}));
    return verifyReadback(a,await this.read(uid,a.id));
  },
  async mutate(uid:string,id:string,command:MutationCommand):Promise<Amendment> {
    const a=parseAmendment(await xtaraApi.post(`${base}/${encodeURIComponent(id)}`,command,{expectedUserId:uid}));
    if(a.id!==id || a.version!==command.expectedVersion+1 || a.checksum!==command.checksum
      || a.status!==({approve:'approved',apply:'applied',discard:'discarded'} as const)[command.action]) throw new Error('Mutation receipt does not match the saved command');
    return verifyReadback(a,await this.read(uid,id));
  },
};
function verifyReadback(expected:Amendment,actual:Amendment):Amendment {
  const {verification: expectedVerification,...expectedSaved}=expected;
  const {verification: actualVerification,...actualSaved}=actual;
  if(canonicalJson(expectedSaved)!==canonicalJson(actualSaved)
    || actual.status!=='discarded' && (!expectedVerification.current || !actualVerification.current)) throw new Error('Independent readback did not verify the saved amendment. Refresh before continuing.');
  return actual;
}
