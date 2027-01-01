import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ConfidenceTable, useConfidence, visibilityLabel } from './CareerConfidence';

const api = vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}));
vi.mock('@/lib/api/client',()=>({xtaraApi:api}));
const item = {title:'Writing',id:'writer',score:55,revision:3,total:4,reviewed:0,verified:true,hidden:false,
  weak:true,provisional:true,fields:[{label:'Earnings',reason:'No cited pay',points:0,max:15}],required:[]};
const child={...item,title:'Copywriting',id:'copy',score:75,weak:false};
const data={rows:[child,item],stamp:'current',bar:60};
const preview={action:'unpublish',changed:[{id:'writer',title:'Writing'},{id:'copy',title:'Copywriting',dependent:true}],
  token:'bound',blocked:[],impact:[{title:'Arts',before:5,after:3}]};
function Fixture({canChange=true}:{canChange?:boolean}) {
  return <ConfidenceTable confidence={useConfidence('admin','1')} uid="admin" canChange={canChange} onBack={vi.fn()}/>;
}
beforeEach(()=>{api.get.mockReset().mockResolvedValue(data);api.post.mockReset();});
const click=async(name:string)=>fireEvent.click(await screen.findByRole('button',{name}));
it('keeps version visibility separate from the draft being edited', () => {
  expect(visibilityLabel(undefined, false)).toBe('Checking visibility…');
  expect(visibilityLabel(undefined, true)).toBe('Visibility unavailable');
  expect(visibilityLabel(item, true, true)).toBe('Live v3');
  expect(visibilityLabel({...item, hidden:true}, true, true)).toBe('Unpublished v3');
  expect(visibilityLabel({...item, hidden:true}, true)).toBe('Unpublished');
});

it('shows scores weakest first with a source breakdown, and no write access for ordinary reviewers',async()=>{
  render(<Fixture canChange={false}/>);
  await screen.findByText('Writing');
  expect(screen.getAllByRole('link').map(link=>link.textContent)).toEqual(['Writing','Copywriting']);
  expect(screen.queryByRole('checkbox')).toBeNull();
  await click('Confidence for Writing, 55 out of 100');
  expect(screen.getByText('No cited pay')).toBeVisible();
  await click('Close');
  await click('Weakest first');
  expect(screen.getAllByRole('link')[0]).toHaveTextContent('Copywriting');
  fireEvent.change(screen.getByLabelText('Confidence filter'),{target:{value:'weak'}});
  expect(screen.queryByText('Copywriting')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});
it('requires a preview, includes dependencies, and verifies all returned statuses',async()=>{
  api.post.mockResolvedValueOnce(preview).mockResolvedValueOnce({...data,verified:true,count:2,stamp:'new',
    rows:data.rows.map(r=>({...r,hidden:true,canRestore:true}))});
  render(<Fixture/>);
  await click('Select weak careers (1)');
  await click('Preview unpublish (1)');
  expect(await screen.findByText(/Included with parent/)).toBeVisible();
  expect(screen.getByText('5 → 3')).toBeVisible();
  expect(api.post.mock.calls[0][1]).toEqual({action:'unpublish',ids:['writer'],stamp:'current',stage:'preview'});
  await click('Unpublish 2');
  expect(await screen.findByText('2 careers unpublished.')).toBeVisible();
  expect(api.post.mock.calls[1][1]).toEqual({action:'unpublish',ids:['writer'],stamp:'current',stage:'apply',token:'bound'});
  fireEvent.change(screen.getByLabelText('Confidence filter'),{target:{value:'hidden'}});
  expect(screen.getByText('Select unpublished (2)')).toBeVisible();
});
it('cancels without writing and disables confirmation for an empty direction', async()=>{
  api.post.mockResolvedValueOnce({...preview,blocked:['Empty direction']});
  render(<Fixture/>);
  await click('Select weak careers (1)');
  await click('Preview unpublish (1)');
  expect(await screen.findByText('Empty direction')).toBeVisible();
  expect(screen.getByText('Unpublish 2')).toBeDisabled();
  await click('Cancel');
  expect(api.post).toHaveBeenCalledTimes(1);
});
it('does not report success after a stale restore or unchanged readback',async()=>{
  api.get.mockResolvedValue({...data,rows:[{...item,hidden:true,canRestore:true}]});
  api.post.mockResolvedValueOnce({...preview,action:'restore',changed:[{id:item.id,title:item.title}]}).mockResolvedValueOnce({...data,count:1,verified:true});
  render(<Fixture/>);
  fireEvent.change(await screen.findByLabelText('Confidence filter'),{target:{value:'hidden'}});
  await click('Select unpublished (1)');
  await click('Preview restore (1)');
  await click('Restore 1');
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t verify'));
  expect(api.post.mock.calls[1][1].action).toBe('restore');
  expect(screen.queryByText(/careers restored/)).toBeNull();
});
