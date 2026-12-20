import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CareerContentVersion } from '@/lib/career-content-versions';
import RequestRefinement from './RequestRefinement';
const api = vi.hoisted(() => ({get: vi.fn(),post:vi.fn()}));
vi.mock('@/lib/api/client', () => ({xtaraApi:api}));
const identity = {collection:'future_directions' as const,recordId:'design'};
const version = {id:'existing',lockVersion:4,revision:2,status:'inReview'} as CareerContentVersion;

it('requires written instructions and confirms an exact saved request',async()=>{
  const done=vi.fn();
  api.get.mockResolvedValueOnce({items:[]});
  api.post.mockResolvedValueOnce({item:{...identity,versionId:'new',state:'queued',requirements:['Shorter sentences.']}});
  render(<RequestRefinement {...identity} title="Design" active={null} onQueued={done}/>);
  fireEvent.click(screen.getByRole('button',{name:'Request refinement'}));
  expect(await screen.findByRole('button',{name:'Send request'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Instructions'),{target:{value:'Shorter sentences.'}});
  fireEvent.click(screen.getByRole('button',{name:'Send request'}));
  await waitFor(()=>expect(done).toHaveBeenCalledOnce());
  expect(api.post).toHaveBeenCalledWith('/admin/career-refinement',{...identity,action:'request',
    instructions:'Shorter sentences.',versionId:null,lockVersion:null});
});
it('binds feedback to the displayed lock and retains it on mismatched readback',async()=>{
  const done=vi.fn();
  api.get.mockResolvedValueOnce({items:[{...identity,requestId:'first',versionId:'existing',state:'inReview',requirements:['First note']}]});
  api.post.mockResolvedValueOnce({item:{...identity,versionId:'different',state:'queued',requirements:['Try again']}});
  render(<RequestRefinement {...identity} title="Design" active={version} onQueued={done}/>);
  fireEvent.click(screen.getByText('Send back with feedback'));
  expect(await screen.findByText('First note')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Feedback'),{target:{value:'Try again'}});
  fireEvent.click(screen.getByText('Requeue revision'));
  await screen.findByRole('alert');
  expect(api.post).toHaveBeenCalledWith('/admin/career-refinement',{...identity,action:'request',
    instructions:'Try again',versionId:version.id,lockVersion:4});
  expect(screen.getByLabelText('Feedback')).toHaveValue('Try again');
  expect(done).not.toHaveBeenCalled();
});
