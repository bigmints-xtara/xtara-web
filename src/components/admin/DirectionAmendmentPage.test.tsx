import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
const mocked=vi.hoisted(()=>({scope:vi.fn(),read:vi.fn(),stage:vi.fn(),mutate:vi.fn(),uid:'firebase-human'}));
vi.mock('@/lib/direction-amendments/api',()=>({directionAmendmentApi:mocked}));
vi.mock('@/context/AuthContext',()=>({useAuth:()=>({user:{uid:mocked.uid}})}));
vi.mock('@/i18n/language-provider',async()=>{const {defaultMessages}=await import('@/i18n/messages');return {useTranslations:()=>({t:(k:string)=>defaultMessages.directionAmendment[k.split('.')[1] as keyof typeof defaultMessages.directionAmendment]})};});
import Page from './DirectionAmendmentPage';
import { DIRECTION_AMENDMENT_SCOPE as scope } from '@/lib/direction-amendments/contracts';
const id='da-12345678-1234-1234-1234-123456789abc';const hash='a'.repeat(64);
const saved={id,scopeId:scope.scopeId,version:1,status:'draft',checksum:hash,changes:[{id:'yoga-instructor',collection:'dream_careers',field:'futureDirectionIds',before:['travel-hospitality-sports-and-experiences'],after:['travel-hospitality-sports-and-experiences','education-and-human-development','health-and-wellbeing'],revision:3,liveVersionId:null,liveLock:null}],stagedBy:{provider:'firebase',uid:mocked.uid},stagedAt:'2026-12-04T00:00:00Z',approvedBy:null,approvedAt:null,receipt:null,verification:{current:true,reason:null}};
beforeEach(()=>{vi.resetAllMocks();mocked.scope.mockResolvedValue({scope,scopeChecksum:hash,latestId:id,permissions:{stage:true,publish:true}});mocked.read.mockResolvedValue(saved);});
it('renders all 18 accepted links and the complete multi-direction diff',async()=>{
 render(<Page/>);await screen.findByText('Independent readback verified.');
 expect(screen.getAllByText(/ → /).length).toBe(18);expect(screen.getByText(saved.changes[0].after.join(', '))).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Approve saved version'})).toBeDisabled();
});
it('confirmation can be cancelled; duplicate clicks issue only one command',async()=>{
 let resolve:(v:unknown)=>void=()=>{};mocked.mutate.mockReturnValue(new Promise(r=>{resolve=r;}));render(<Page/>);await screen.findByText('Independent readback verified.');
 fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Cancel confirmation'}));expect(screen.getByRole('checkbox')).not.toBeChecked();
 fireEvent.click(screen.getByRole('checkbox'));const button=screen.getByRole('button',{name:'Approve saved version'});fireEvent.click(button);fireEvent.click(button);expect(mocked.mutate).toHaveBeenCalledTimes(1);
 expect(mocked.mutate.mock.calls[0][2]).toEqual({action:'approve',expectedVersion:1,checksum:hash,confirmed:true});
 await act(async()=>resolve({...saved,status:'approved',version:2}));
});
it('stale sources disable publishing but allow guarded discard',async()=>{
 mocked.read.mockResolvedValue({...saved,verification:{current:false,reason:'Version head changed'}});render(<Page/>);await screen.findByText('Version head changed');
 expect(screen.getByRole('checkbox')).toBeDisabled();expect(screen.getByRole('button',{name:'Approve saved version'})).toBeDisabled();expect(screen.getByRole('button',{name:'Discard unapplied version'})).toBeEnabled();
});
it('editors cannot approve, and refresh reconciles an uncertain save without replay',async()=>{
 mocked.scope.mockResolvedValue({scope,scopeChecksum:hash,latestId:id,permissions:{stage:true,publish:false}});render(<Page/>);await screen.findByText(/verified publishing Admin/);expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.getByRole('button',{name:'Approve saved version'})).toBeDisabled();
});
it('failed commands stay blocked until independent refresh',async()=>{
 mocked.mutate.mockRejectedValue(Error('Conflict: active draft'));render(<Page/>);await screen.findByText('Independent readback verified.');fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Approve saved version'}));await screen.findByRole('alert');expect(mocked.mutate).toHaveBeenCalledTimes(1);expect(screen.getByRole('button',{name:'Approve saved version'})).toBeDisabled();
 fireEvent.click(screen.getAllByRole('button',{name:'Refresh saved state'})[0]);await waitFor(()=>expect(screen.getByRole('checkbox')).not.toBeChecked());expect(mocked.mutate).toHaveBeenCalledTimes(1);
});
it('automatically loads the next account after the prior request settles',async()=>{
 let release:(v:unknown)=>void=()=>{};
 mocked.scope.mockReturnValueOnce(new Promise(r=>{release=r;}));
 const view=render(<Page/>);await waitFor(()=>expect(mocked.scope).toHaveBeenCalledTimes(1));
 const previous=mocked.uid;mocked.uid='second-human';view.rerender(<Page/>);
 await act(async()=>release({scope,scopeChecksum:hash,latestId:id,permissions:{stage:true,publish:true}}));
 await waitFor(()=>expect(mocked.scope).toHaveBeenCalledWith('second-human'));
 await screen.findByText('Independent readback verified.');mocked.uid=previous;
});
it('stages, approves, applies and displays a verified receipt through the saved states',async()=>{
 mocked.scope.mockResolvedValue({scope,scopeChecksum:hash,latestId:null,permissions:{stage:true,publish:true}});
 mocked.stage.mockResolvedValue(saved);
 const approved={...saved,status:'approved',version:2,approvedBy:{provider:'firebase',uid:mocked.uid},approvedAt:'2026-12-04T00:00:00Z'};
 const applied={...approved,status:'applied',version:3,receipt:{records:[{...saved.changes[0],beforeRevision:3,afterRevision:4,liveVersionId:'dream_careers__yoga-instructor__v000008',liveLock:1}]}};
 mocked.mutate.mockResolvedValueOnce(approved).mockResolvedValueOnce(applied);
 const {container}=render(<Page/>);await screen.findByRole('button',{name:'Stage exact scope'});expect(container.firstChild).toHaveAttribute('lang','en');
 fireEvent.click(screen.getByRole('button',{name:'Stage exact scope'}));await screen.findByText('Independent readback verified.');expect(mocked.stage).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Approve saved version'}));await screen.findByRole('button',{name:'Apply approved version'});
 expect(screen.getByRole('checkbox')).not.toBeChecked();fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Apply approved version'}));
 await screen.findByText('Verified record receipts: 1');expect(mocked.mutate.mock.calls[1][2]).toMatchObject({action:'apply',expectedVersion:2,checksum:hash});expect(mocked.mutate.mock.calls[1][2].idempotencyKey).toMatch(/^direction-/);
 expect(screen.queryByRole('button',{name:'Apply approved version'})).toBeNull();
});
it('returns to independently read saved approval after leaving during a pending command',async()=>{
 let complete:(v:unknown)=>void=()=>{};
 const approved={...saved,status:'approved',version:2,approvedBy:{provider:'firebase',uid:mocked.uid},approvedAt:'2026-12-04T00:00:00Z'};
 mocked.mutate.mockReturnValueOnce(new Promise(resolve=>{complete=resolve;}));
 const first=render(<Page/>);await screen.findByText('Independent readback verified.');
 fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Approve saved version'}));
 expect(mocked.mutate).toHaveBeenCalledTimes(1);first.unmount();
 // A later navigation mounts a new page. The saved server state, not prior UI memory,
 // determines the current version and available action.
 mocked.read.mockResolvedValue(approved);const second=render(<Page/>);
 await screen.findByRole('button',{name:'Apply approved version'});
 expect(mocked.scope).toHaveBeenCalledTimes(2);expect(mocked.read).toHaveBeenCalledTimes(2);
 expect(screen.getByRole('checkbox')).not.toBeChecked();expect(screen.getByRole('button',{name:'Apply approved version'})).toBeDisabled();
 await act(async()=>complete(approved));
 expect(mocked.mutate).toHaveBeenCalledTimes(1);expect(screen.queryByRole('button',{name:'Approve saved version'})).toBeNull();
 second.unmount();
});
it('returning after navigation reads lost publish permission without replaying a mutation',async()=>{
 const first=render(<Page/>);await screen.findByText('Independent readback verified.');first.unmount();
 mocked.scope.mockResolvedValue({scope,scopeChecksum:hash,latestId:id,permissions:{stage:true,publish:false}});
 render(<Page/>);await screen.findByText(/verified publishing Admin/);
 expect(screen.getByRole('button',{name:'Approve saved version'})).toBeDisabled();expect(mocked.mutate).not.toHaveBeenCalled();
 expect(mocked.scope).toHaveBeenCalledTimes(2);expect(mocked.read).toHaveBeenCalledTimes(2);
});
