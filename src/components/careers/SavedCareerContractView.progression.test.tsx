import {fireEvent,render,screen,within} from '@testing-library/react';
import {beforeEach,expect,it} from 'vitest';
import SavedCareerContractView from './SavedCareerContractView';
import {parseSavedCareerScreen} from '@/lib/saved-career-screen';
import fixture from './fixtures/software-engineering-progression-screen.json';
beforeEach(()=>window.history.replaceState(null,'','/'));
it('keeps the exact API professional track in Overview through Study and return',async()=>{
 const model=parseSavedCareerScreen(fixture.screen);expect(model).toBeDefined();
 render(<SavedCareerContractView screen={model!} retry={()=>{throw Error('Unexpected retry');}}/>);
 const progression=document.querySelector('[data-section="progression"]') as HTMLElement;
 expect(progression).toBeVisible();const expected=fixture.screen.sections.find(s=>s.id==='progression')!.blocks.find(b=>b.kind==='list')!;
 expect(within(progression).getAllByRole('listitem').map(e=>e.textContent)).toEqual('items' in expected?expected.items:[]);
 for(const block of fixture.screen.sections.find(s=>s.id==='progression')!.blocks){if(block.kind==='text' && 'text' in block)expect(within(progression).getByText(block.text!)).toBeVisible();}
 expect(screen.getByRole('link',{name:'UK Government Digital and Data Profession — software developer'})).toHaveAttribute('href','https://understand-digital-data-roles-skills.service.gov.uk/role/software-developer/');
const source=screen.getByRole('link',{name:'UK Government Digital and Data Profession — software developer'});
expect(source).toHaveAttribute('target','_blank');
expect(source).toHaveAttribute('rel','noopener noreferrer');
expect(source).toHaveAttribute('data-variant','surface');
expect(source.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
expect(source).toHaveAccessibleName('UK Government Digital and Data Profession — software developer');
 fireEvent.keyDown(screen.getByRole('tab',{name:'Study & colleges'}),{key:'Enter'});
 expect(await screen.findByText('Ordinary study guidance remains in Study.')).toBeVisible();
 expect(document.querySelector('[data-section="progression"]')).toBeNull();
 fireEvent.keyDown(screen.getByRole('tab',{name:'Overview'}),{key:'Enter'});
 expect(await screen.findByText('Junior Software Developer: Deliver small software components under supervision and learn to test and fix them.')).toBeVisible();
 expect(within(document.querySelector('[data-section="progression"]') as HTMLElement).getAllByRole('listitem')).toHaveLength(5);
});
