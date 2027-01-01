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
  fireEvent.click(screen.getByRole('button',{name:'Ask for changes'}));
  expect(await screen.findByRole('button',{name:'Send request'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Instructions'),{target:{value:'Shorter sentences.'}});
  fireEvent.click(screen.getByRole('button',{name:'Send request'}));
  await waitFor(()=>expect(done).toHaveBeenCalledOnce());
  expect(api.post).toHaveBeenCalledWith('/admin/career-refinement',{...identity,action:'request',
    instructions:'Shorter sentences.',versionId:null,lockVersion:null},{expectedUserId:undefined});
});
it('binds feedback to the displayed lock and retains it on mismatched readback',async()=>{
  const done=vi.fn();
  api.get.mockResolvedValueOnce({items:[{...identity,requestId:'first',versionId:'existing',state:'inReview',requirements:['First note']}]});
  api.post.mockResolvedValueOnce({item:{...identity,versionId:'different',state:'queued',requirements:['Try again']}});
  render(<RequestRefinement {...identity} title="Design" active={version} onQueued={done}/>);
  fireEvent.click(screen.getByText('Ask for changes'));
  expect(await screen.findByText('First note')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Feedback'),{target:{value:'Try again'}});
  fireEvent.click(screen.getByText('Send request'));
  await screen.findByRole('alert');
  expect(api.post).toHaveBeenCalledWith('/admin/career-refinement',{...identity,action:'request',
    instructions:'Try again',versionId:version.id,lockVersion:4},{expectedUserId:undefined});
  expect(screen.getByLabelText('Feedback')).toHaveValue('Try again');
  expect(done).not.toHaveBeenCalled();
});

it('only reopens an approved version on send and uses the returned draft lock for feedback', async () => {
  const approved = {...version, ...identity, collectionName: identity.collection, status:'approved' as const};
  const done = vi.fn();
  api.post.mockClear();
  api.get.mockResolvedValueOnce({items:[]});
  api.post.mockResolvedValueOnce({...approved,status:'draft',lockVersion:5})
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({item:{...identity,versionId:version.id,state:'queued',requirements:['Please shorten.']}});
  render(<RequestRefinement {...identity} title="Design" active={approved} userId="staff" onRefresh={vi.fn()} onQueued={done}/>);
  fireEvent.click(screen.getByText('Ask for changes'));
  expect(await screen.findByText(/Sending clears this approval/)).toBeVisible();
  fireEvent.change(await screen.findByLabelText('Instructions'),{target:{value:'Please shorten.'}});
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Send request'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Returned to draft');
  expect(screen.getByLabelText('Instructions')).toHaveValue('Please shorten.');
  expect(done).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Send request'));
  await waitFor(()=>expect(done).toHaveBeenCalledOnce());
  expect(api.post.mock.calls.map(call=>call[0].split('/').at(-1))).toEqual(['return-to-draft','career-refinement','career-refinement']);
  expect(api.post).toHaveBeenLastCalledWith('/admin/career-refinement',{...identity,action:'request',
    instructions:'Please shorten.',versionId:version.id,lockVersion:5},{expectedUserId:'staff'});
});
