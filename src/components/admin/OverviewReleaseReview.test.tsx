import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import OverviewReleaseReview from './OverviewReleaseReview';
import Evidence from './CareerReviewEvidencePanel';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api/client', () => ({ xtaraApi: api }));
const props = { careerId: 'research', userId: 'staff', mayPublish: true };
const citation = { label: 'Role listing', url: 'https://example.org/jobs', locator: 'Page 4', checkedOn: '2026-12-28' };
const role = { kind: 'jobRole', id: 'field', title: 'Field researcher', stage: 'experienced',
  description: 'Observe interviews.', editorialReview: 'features/queue/replay-receipt.json@abc', editorialPath: 'content.studentGuidance.items[work]', sources: [citation] };
const draft = { id: '12345678-abcd-4fff-8123-000000000001', state: 'draft', canonical_revision: 6,
  career_id: 'research', lock_version: 1, checksum: 'a'.repeat(64), previous_id: null, review_note: null,
  facts: { careerId: 'research', schemaVersion: 1, catalogueCommit: 'abc', englishSha256: 'b'.repeat(64), facts: [role] } };
const approved = { ...draft, lock_version: 2, state: 'approved', review_note: 'Verified role' };
const live = { ...approved, state: 'live', lock_version: 3 };
const base = { active: draft, live: null, canonicalRevision: 6 };
const path = '/admin/career-overview-facts/research';
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
beforeEach(() => { api.post.mockReset().mockResolvedValue({}); api.get.mockReset().mockResolvedValue(base); });

it('opens only on demand, and requires separate, version-bound decisions and readbacks', async () => {
  api.get.mockResolvedValueOnce(base).mockResolvedValueOnce({ ...base, active: approved })
    .mockResolvedValueOnce({ ...base, active: null, live });
  render(<Evidence userId="staff" collection="dream_careers" recordId="research" versions={[]} mayRecord />);
  expect(api.get).not.toHaveBeenCalled();
  click('Review overview');
  expect(await screen.findByText(role.title)).toBeVisible();
  expect(screen.getByText('Based on career version 6')).toBeVisible();
  expect(document.body.textContent).not.toMatch(/12345678-abcd|replay-receipt|studentGuidance|Lock 1/);
  expect(screen.getByRole('link', { name: citation.label })).toHaveAttribute('href', citation.url);
  expect(api.get).toHaveBeenCalledWith(path, { cache: 'no-store', expectedUserId: 'staff' });
  expect(screen.getByRole('button', { name: 'Approve overview' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Review rationale'), { target: { value: '  Verified role ' } });
  click('Approve overview');
  expect(await screen.findByText(/Approval recorded/)).toBeVisible();
  const binding = { releaseId: draft.id, checksum: draft.checksum };
  expect(api.post).toHaveBeenCalledExactlyOnceWith(path, {
    ...binding, action: 'approve', lockVersion: 1, reviewNote: 'Verified role',
  }, { expectedUserId: 'staff' });
  click('Publish English overview');
  await screen.findByText(/English overview published/);
  expect(api.post).toHaveBeenLastCalledWith(path, { ...binding, action: 'promote', lockVersion: 2 }, { expectedUserId: 'staff' });
  expect(api.get).toHaveBeenCalledTimes(3);
  expect(screen.queryByRole('button', { name: 'Publish English overview' })).toBeNull();
});

it('keeps editors read-only and drops the open review when the career changes', async () => {
  const view = render(<Evidence userId="staff" collection="dream_careers" recordId="research" versions={[]} mayRecord={false} />);
  click('Review overview');
  await screen.findByText('A human Admin must approve and publish this release.');
  expect(screen.queryByLabelText('Review rationale')).toBeNull();
  view.rerender(<Evidence userId="staff" collection="dream_careers" recordId="doctor" versions={[]} mayRecord />);
  expect(screen.queryByText(role.title)).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});

it('does not approve a stale revision or display an unsafe source link', async () => {
  const unsafe = { ...role, sources: [{ ...citation, url: 'javascript:void(0)' }] };
  api.get.mockResolvedValueOnce({ ...base, active: { ...draft, facts: { ...draft.facts, facts: [unsafe] } } })
    .mockResolvedValueOnce({ ...base, canonicalRevision: 7 });
  render(<OverviewReleaseReview {...props} />);
  click('Review overview');
  await screen.findByRole('alert');
  expect(screen.queryByRole('link')).toBeNull();
  click('Retry overview');
  await screen.findByText(/out of date/);
  expect(screen.queryByLabelText('Review rationale')).toBeNull();
});

it('never claims success or retries a write if the readback disagrees', async () => {
  api.get.mockResolvedValueOnce({ ...base, active: approved }).mockResolvedValueOnce({ ...base, active: null,
    live: { ...live, checksum: 'c'.repeat(64) } });
  render(<OverviewReleaseReview {...props} />);
  click('Review overview');
  await screen.findByText('Publish English overview');
  click('Publish English overview');
  await screen.findByRole('alert');
  expect(screen.queryByText(/English overview published/)).toBeNull();
  click('Retry overview');
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
  expect(api.post).toHaveBeenCalledTimes(1);
});

it('requires a fresh read after a failed approval and clears the rationale', async () => {
  api.post.mockRejectedValueOnce(new Error('Conflict'));
  render(<OverviewReleaseReview {...props} />);
  click('Review overview');
  fireEvent.change(await screen.findByLabelText('Review rationale'), { target: { value: 'Reviewed' } });
  click('Approve overview');
  expect(await screen.findByRole('alert')).toHaveTextContent('Conflict');
  click('Retry overview');
  expect(await screen.findByLabelText('Review rationale')).toHaveValue('');
});
