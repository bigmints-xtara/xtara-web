import { expect, it, vi } from 'vitest';
const http=vi.hoisted(()=>({get:vi.fn()}));
vi.mock('@/lib/api/client',()=>({xtaraApi:http}));
import { getCareerExplorer } from '@/lib/career-explorer-api';
import { readExploreState } from '@/components/careers/explorer/state';
import fixture from './explorer-fixture.json';
import { DIRECTION_AMENDMENT_SCOPE as scope } from './contracts';
it('web contract preserves all 18 accepted links, long Direction lists and nested specializations',async()=>{
 http.get.mockResolvedValue(structuredClone(fixture));const view=await getCareerExplorer('en');
 expect(view.careers).toHaveLength(175);expect(view.directions).toHaveLength(11);
 expect(view.directions.reduce((n,d)=>n+d.careerIds.length,0)).toBe(102);
 for(const e of scope.edges){expect(view.directions.find(d=>d.id===e.directionId)!.careerIds).toContain(e.careerId);expect(view.careers.find(c=>c.id===e.careerId)!.directionIds).toContain(e.directionId);}
 expect(view.careers.find(c=>c.id==='yoga-instructor')!.directionIds).toHaveLength(3);
 expect(Math.max(...view.directions.map(d=>d.careerIds.length))).toBeGreaterThan(10);
 const roots=new Set(scope.roster.filter(r=>r.kind==='dream_career').map(r=>r.id));
 expect(view.directions.flatMap(d=>d.careerIds).every(id=>roots.has(id))).toBe(true);
 for(const e of scope.edges){const selected=readExploreState(`direction=${e.directionId}&career=${e.careerId}`,view);expect(selected.direction).toBe(e.directionId);expect(selected.career).toBe(e.careerId);}
 expect(scope.roster.filter(r=>r.kind==='specialization')).toHaveLength(91);
});
