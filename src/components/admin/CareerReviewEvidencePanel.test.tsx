import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import Panel from './CareerReviewEvidencePanel';
import type { CareerContentVersion } from '@/lib/career-content-versions';
import type { ReviewSnapshot } from '@/lib/career-review-evidence';
const api = vi.hoisted(() => ({ get: vi.fn(), record: vi.fn(), revoke: vi.fn() }));
vi.mock('@/lib/career-review-evidence', () => ({ getReviewSnapshot: api.get, recordReviewEvidence: api.record, revokeReviewEvidence: api.revoke }));
const versions = [{ id: 'v2', revision: 2, status: 'inReview' }] as CareerContentVersion[];
const snapshot: ReviewSnapshot = { versionId: 'v2', lockVersion: 3, status: 'inReview', contentChecksum: 'digest-v2', content: { title: 'Exact snapshot', studentGuide: { howToGetThere: { subjects: [{ guidance: 'Study maths.' }] }, sources: [{ id: 'official-source', label: 'Career handbook', organization: 'Education Board', url: 'https://example.org', reviewStatus: 'reviewed' }] } }, receipts: [], coverage: { complete: false, blockers: ['Missing Hindi review'] }, allowedScopes: { grades: ['grade8', 'grade11', 'grade12'], locales: ['en', 'ml', 'hi', 'ta'], jurisdictions: ['Kerala', 'Tamil Nadu'] } };
beforeEach(() => { vi.clearAllMocks(); api.get.mockResolvedValue(snapshot); });
async function selectVersion(mayRecord = true) {
  render(<Panel collection="dream_careers" recordId="doctor" versions={versions} mayRecord={mayRecord} />);
  expect(api.get).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Content version'), { target: { value: 'v2' } });
  await screen.findByText(/Saved version · In review/);
}
it('pins an explicit version and keeps editors read-only', async () => {
  await selectVersion(false);
  expect(screen.getByText(/verified human Admin/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Record review evidence' })).toBeNull();
  expect(screen.getByText('Finish recording the required reviews.')).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith({ collection: 'dream_careers', recordId: 'doctor', versionId: 'v2' });
});
it('submits only explicitly selected scope and retains notes/idempotency after a failure', async () => {
  await selectVersion();
  fireEvent.click(screen.getByText('Record a review'));
  fireEvent.change(screen.getByLabelText('Review type'), { target: { value: 'jurisdiction' } });
  expect(screen.getByLabelText('Kerala')).not.toBeChecked();
  expect(screen.getByLabelText('Tamil Nadu')).not.toBeChecked();
  fireEvent.click(screen.getByLabelText('Kerala'));
  fireEvent.click(screen.getByLabelText('Grade 11'));
  fireEvent.click(screen.getByLabelText('English'));
  fireEvent.click(screen.getByLabelText(/Study maths/));
  fireEvent.click(screen.getByLabelText(/Career handbook/));
  fireEvent.change(screen.getByLabelText(/Supported claims/), { target: { value: 'Reviewed claim' } });
  fireEvent.change(screen.getByLabelText(/Applicability rationale/), { target: { value: 'This evidence specifically supports Kerala.' } });
  fireEvent.click(screen.getByLabelText(/I reviewed this exact/));
  api.record.mockRejectedValueOnce(new Error('Readback unavailable')).mockResolvedValueOnce(snapshot);
  fireEvent.click(screen.getByRole('button', { name: 'Record review evidence' }));
  await screen.findByRole('alert');
  expect(screen.getByLabelText(/Supported claims/)).toHaveValue('Reviewed claim');
  fireEvent.click(screen.getByRole('button', { name: 'Record review evidence' }));
  await screen.findByText(/Review evidence saved and verified/);
  expect(api.record.mock.calls[0][1]).toEqual(api.record.mock.calls[1][1]);
  expect(api.record.mock.calls[0][1]).toMatchObject({ contentPaths: ['studentGuide.howToGetThere.subjects.0.guidance'], expectedLockVersion: 3, expectedContentChecksum: 'digest-v2', sourceIds: ['official-source'], scope: { grades: ['grade11'], locales: ['en'], jurisdictions: ['Kerala'] } });
});
it('retries snapshot failures without manufacturing review coverage', async () => {
  api.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(snapshot);
  render(<Panel collection="dream_careers" recordId="doctor" versions={versions} mayRecord />);
  fireEvent.change(screen.getByLabelText('Content version'), { target: { value: 'v2' } });
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Retry snapshot' }));
  await waitFor(() => expect(screen.getByText('Before publishing')).toBeInTheDocument());
});
it('shows server receipt identity and requires a reason before revocation', async () => {
  const receipt = { id: 'review-1', versionId: 'v2', contentChecksum: 'digest-v2', idempotencyKey: 'request-1', kind: 'factual' as const, scope: { grades: ['grade11'], locales: ['en'], jurisdictions: ['Kerala'] }, contentPaths: ['studentGuide.aboutCareer.whatYouDo'], sourceIds: ['official'], supportedClaims: ['Checked statement'], applicabilityRationale: 'Applies to this selected scope.', reviewedBy: 'human-admin', reviewedAt: '2026-11-02T00:00:00Z', revoked: false };
  api.get.mockResolvedValue({ ...snapshot, receipts: [receipt] });
  api.revoke.mockResolvedValue({ ...snapshot, lockVersion: 4, receipts: [{ ...receipt, revoked: true }] });
  await selectVersion();
  expect(screen.getByText(/Review 1 ·/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Revoke review' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Revocation reason for review 1'), { target: { value: 'Evidence is no longer applicable.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Revoke review' }));
  await screen.findByText(/Review revocation saved and verified/);
  expect(api.revoke).toHaveBeenCalledWith(expect.objectContaining({ versionId: 'v2' }), 'review-1', expect.objectContaining({ reason: 'Evidence is no longer applicable.', expectedLockVersion: 3, expectedContentChecksum: 'digest-v2' }));
  expect(screen.getByText('factual · Revoked')).toBeInTheDocument();
});

it('keeps approved versions reviewable and groups repeated diagnostics into publication tasks', async () => {
  const sources = Array.from({ length: 20 }, (_, i) => ({ id: 's' + i, reviewStatus: 'pending' }));
  const blockers = ['ml profile title is missing', 'ml profile dailyWork.0 is missing', 'hi has 97 untranslated guide fields before fallback',
    'ta profile summary is missing', 'translation: 720 grade/language/jurisdiction combinations lack current human evidence',
    ...sources.map((_, i) => 'Guide: $.sources[' + i + '].reviewStatus: source must be reviewed before publication')];
  api.get.mockResolvedValue({ ...snapshot, status: 'approved', content: { studentGuide: { sources } }, coverage: { complete: false, blockers } });
  render(<Panel collection="dream_careers" recordId="doctor" versions={[{ ...versions[0], status: 'approved' }]} mayRecord directApproval />);
  expect(await screen.findByText('Complete the Malayalam, Hindi, and Tamil text.')).toBeVisible();
  expect(screen.getAllByText('Review 20 guide sources.')).toHaveLength(1);
  expect(screen.getByText('Record a review').closest('details')).not.toHaveAttribute('open');
  fireEvent.click(screen.getByText('Record a review'));
  expect(screen.getByRole('button', { name: 'Record review evidence' })).toBeVisible();
  expect(screen.queryByText(/dailyWork|720|reviewStatus:/)).toBeNull();
});

it('offers only real translated text, without source or storage identifiers', async () => {
  api.get.mockResolvedValue({ ...snapshot, content: { ...snapshot.content,
    translations: { en: { title: 'Example' }, ml: { title: 'ഉദാഹരണം' } },
    studentGuideTranslations: { ml: { aboutCareer: { whatYouDo: 'പ്രവർത്തനം', sourceIds: ['private-source'] } } },
  } });
  await selectVersion();
  fireEvent.click(screen.getByText('Record a review'));
  fireEvent.change(screen.getByLabelText('Review type'), { target: { value: 'translation' } });
  expect(screen.getByLabelText(/Malayalam.*പ്രവർത്തനം/)).toBeVisible();
  expect(screen.queryByLabelText(/Hindi.*Example/)).toBeNull();
  expect(document.body.textContent).not.toMatch(/private-source|studentGuide\.|official-source/);
});
