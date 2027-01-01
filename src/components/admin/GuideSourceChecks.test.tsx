import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { CareerContentVersion } from '@/lib/career-content-versions';
import Panel from './CareerReviewEvidencePanel';

const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));
vi.mock('@/lib/career-review-evidence', () => ({
  getReviewSnapshot: api.get, recordReviewEvidence: vi.fn(), revokeReviewEvidence: vi.fn(),
}));

const careerId = 'designer';
const guide = {
  careerId, locale: 'en', schemaVersion: 1,
  provenance: { sourceVersion: 'editor-123abcd-' + 'd'.repeat(64), sourceIds: ['career'] },
  sources: [
    { id: 'career', label: 'Career guide', organization: 'Board', reviewStatus: 'pending', url: 'https://example.org/career' },
    { id: 'pay', label: 'Pay notice', organization: 'Institute', reviewStatus: 'pending', url: 'https://example.org/pay' },
  ],
  aboutCareer: {
    whatYouDo: 'Study real users.',
    activities: [{ sourceIds: ['career'], description: 'Observe interviews.' }],
    earnings: [{ sourceIds: ['pay'], geography: 'Hyderabad', currency: 'INR', amountMin: 800000, amountMax: 900000, asOf: '2026-01-12', period: 'year' }],
  },
};
function version(status: CareerContentVersion['status'] = 'draft'): CareerContentVersion {
  return {
    schemaVersion: 1, basedOnVersionId: null, createdAt: '2026-12-30', updatedAt: '2027-01-01', createdBy: 'editor', updatedBy: 'admin',
    id: 'dream_careers__designer__v000003', revision: 3, status, recordId: careerId, collectionName: 'dream_careers',
    approvedBy: status === 'approved' ? 'admin' : undefined, approvedAt: status === 'approved' ? '2027-01-01' : undefined,
    content: { studentGuide: guide }, lockVersion: 4,
  };
}
function snapshot(active: CareerContentVersion) {
  return {
    versionId: active.id, lockVersion: active.lockVersion, status: active.status, contentChecksum: 'check-1', content: active.content,
    receipts: [], coverage: { complete: false, blockers: [] }, allowedScopes: { grades: ['grade8'], jurisdictions: ['Kerala'], locales: ['en'] },
  };
}
function panel(active: CareerContentVersion, userId = 'admin', mayRecord = true) {
  return <Panel mayRecord={mayRecord} directApproval userId={userId} collection="dream_careers" recordId={careerId}
    versions={[active]} sourceChecks={{ active, saving: false, save: api.save }} />;
}
beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue(snapshot(version()));
});

it('compares the saved claims per source and saves only explicitly checked sources after opening', async () => {
  render(panel(version()));
  const section = await screen.findByRole('region', { name: 'Guide sources' });
  const pay = within(section).getByText('Pay notice · Pending');
  fireEvent.click(pay);
  const row = within(pay.closest('details')!);
  expect(row.getByText('800000')).toBeVisible();
  expect(row.getByText('900000')).toBeVisible();
  expect(row.getByText('Hyderabad')).toBeVisible();
  expect(row.queryByText('Observe interviews.')).toBeNull();
  expect(row.queryByText('Study real users.')).toBeNull();
  const check = row.getByRole('checkbox');
  expect(check).toBeDisabled();
  expect(within(section).getByRole('button')).toBeDisabled();
  const link = row.getByRole('link');
  expect(link).toHaveAttribute('href', guide.sources[1].url);
  fireEvent.click(link);
  expect(check).not.toBeChecked();
  fireEvent.click(check);
  expect(api.save).not.toHaveBeenCalled();
  api.save.mockRejectedValueOnce(new Error('Readback unavailable'));
  fireEvent.click(within(section).getByRole('button'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Readback unavailable');
  expect(check).toBeChecked();
  expect(api.save).toHaveBeenCalledWith(['pay']);
  expect(within(section).getByText('Observe interviews.')).toBeInTheDocument();
  expect(within(section).getByText('Study real users.')).toBeInTheDocument();
});

it.each(['approved', 'inReview'] as const)('requires explicit return to draft for %s', async status => {
  const active = version(status);
  api.get.mockResolvedValue(snapshot(active));
  render(panel(active));
  const section = await screen.findByRole('region', { name: 'Guide sources' });
  expect(within(section).getByText('Back to draft')).toBeVisible();
  expect(within(section).getByText(/An Admin must approve/)).toBeVisible();
  expect(section.querySelector('input, button')).toBeNull();
  expect(api.save).not.toHaveBeenCalled();
});

it('resets selections on account change and prevents read-only and stale draft saves', async () => {
  const { rerender } = render(panel(version()));
  const section = await screen.findByRole('region', { name: 'Guide sources' });
  const summary = within(section).getByText('Career guide · Pending');
  fireEvent.click(summary);
  const row = within(summary.closest('details')!);
  fireEvent.click(row.getByRole('link'));
  fireEvent.click(row.getByRole('checkbox'));
  expect(within(section).getByRole('button')).toBeEnabled();
  rerender(panel(version(), 'other'));
  expect(await screen.findByRole('button', { name: 'Save source checks (0)' })).toBeDisabled();
  rerender(panel(version(), 'viewer', false));
  expect(await screen.findByText('Only a human Admin can save source checks.')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Save source checks/ })).toBeNull();
  rerender(panel({ ...version(), lockVersion: 8 }));
  expect(await screen.findByRole('alert')).toHaveTextContent('version has changed');
  expect(screen.queryByRole('button', { name: /Save source checks/ })).toBeNull();
  expect(api.save).not.toHaveBeenCalled();
});

it('does not label broken, expired or rejected references reviewed and offers no attestation for them', async () => {
  const invalid = { ...guide, sources: [
    { ...guide.sources[0], url: 'https://broken:secret@example.org/' },
    { ...guide.sources[1], staleAfter: '2001-02-03' },
    { ...guide.sources[1], id: 'rejected', label: 'Old pay', reviewStatus: 'rejected' },
  ] };
  const active = { ...version(), content: { studentGuide: invalid } };
  api.get.mockResolvedValue(snapshot(active));
  render(panel(active));
  const section = await screen.findByRole('region', { name: 'Guide sources' });
  expect(within(section).getByText('Career guide · Link unavailable')).toBeVisible();
  expect(within(section).getByText('Pay notice · Expired')).toBeVisible();
  expect(within(section).getByText('Old pay · Rejected')).toBeVisible();
  expect(section.querySelector('input, button')).toBeNull();
  expect(section.querySelector('a[href*="secret"]')).toBeNull();
});
