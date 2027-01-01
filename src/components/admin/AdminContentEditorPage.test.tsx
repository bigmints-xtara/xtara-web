import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { xtaraApi } from '@/lib/api/client';
import type { Story } from '@/types/admin';

const service = vi.hoisted(() => ({
  publish: vi.fn(),
  create: vi.fn(),
  getById: vi.fn(),
  getPage: vi.fn(),
  update: vi.fn(),
}));
const approval = vi.hoisted(() => ({ approve: vi.fn() }));
const versions = vi.hoisted(() => ({ history: vi.fn(), createDraft: vi.fn(), saveDraft: vi.fn(), action: vi.fn() }));
const evidence = vi.hoisted(() => ({ getReviewSnapshot: vi.fn(), recordReviewEvidence: vi.fn(), revokeReviewEvidence: vi.fn() }));
vi.mock('@/lib/career-review-evidence', () => evidence);
const auth = vi.hoisted(() => ({ useAuth: vi.fn() }));

vi.mock('@/lib/services/adminService', () => ({
  AdminService: class {
    publish = service.publish;
    create = service.create;
    getById = service.getById;
    getPage = service.getPage;
    update = service.update;
  },
}));
vi.mock('@/lib/admin-content-approval', () => ({ adminContentApprovalApi: approval }));
vi.mock('@/lib/career-content-versions', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/career-content-versions')>(),
  careerContentVersionsApi: versions,
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: auth.useAuth }));

import { createEmptyDreamCareer } from '@/lib/admin/configs/curatedDreamCareersConfig';
import AdminContentEditorPage from './AdminContentEditorPage';

const story: Story = {
  id: 'story-1',
  title: 'A real story',
  description: 'This is the learner-facing story preview.',
  image: '',
  career_clusters: ['technology'],
  published: false,
  draft: true,
  inReview: false,
  featured: false,
  ad: false,
  byXtara: true,
  careerRelevance: ['software developer'],
  futureDirectionIds: ['technology'],
  dreamCareerIds: ['software-developer'],
  skillIds: [],
  gradeStages: [],
  topics: [],
  slides: [],
};

describe('AdminContentEditorPage', () => {
  const push = vi.fn();
  const replace = vi.fn();

  beforeEach(() => {
    Object.values(evidence).forEach((mock) => mock.mockReset());
    evidence.getReviewSnapshot.mockResolvedValue({ lockVersion: 3, status: 'approved', coverage: { complete: true } });
    service.publish.mockReset();
    service.create.mockReset();
    service.getById.mockReset();
    service.getPage.mockReset();
    service.getPage.mockResolvedValue({ items: [], total: 0, page: 1, limit: 50, totalPages: 0, availableDomains: ['all'] });
    service.update.mockReset();
    approval.approve.mockReset();
    Object.values(versions).forEach((mock) => mock.mockReset());
    versions.history.mockResolvedValue({ live: null, active: null, versions: [] });
    auth.useAuth.mockReturnValue({ userProfile: { adminRole: 'super_admin' } });
    vi.stubGlobal('confirm', vi.fn(() => true));
    push.mockReset();
    replace.mockReset();
    vi.mocked(useRouter).mockReturnValue({ push, replace } as unknown as ReturnType<typeof useRouter>);
  });

  it('cancels without a write and restores keyboard focus to the invoker', async () => {
    auth.useAuth.mockReturnValue({ userProfile: { adminRole: 'admin' } });
    service.getById.mockResolvedValue({ ...createEmptyDreamCareer(), id: 'cancel-role' });
    render(<AdminContentEditorPage contentType="dream-careers" recordId="cancel-role" />);
    const button = await screen.findByRole('button', { name: 'Approve' });
    button.focus();
    fireEvent.click(button);
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toHaveFocus());
    fireEvent.click(cancel);
    await waitFor(() => expect(button).toHaveFocus());
    expect(approval.approve).not.toHaveBeenCalled();
  });
  it('discards a pending approval when the route changes', async () => {
    auth.useAuth.mockReturnValue({ userProfile: { adminRole: 'admin' } });
    service.getById.mockResolvedValue({ ...createEmptyDreamCareer(), id: 'old-role' });
    const view = render(<AdminContentEditorPage contentType="dream-careers" recordId="old-role" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await screen.findByRole('alertdialog');
    view.rerender(<AdminContentEditorPage contentType="dream-careers" recordId="new-role" />);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(approval.approve).not.toHaveBeenCalled();
  });
  it('distinguishes the draft from an unpublished version in the editor', async () => {
    const content = { ...createEmptyDreamCareer(), id: 'doctor', status: 'published', published: true };
    const live = { id: 'v3', recordId: 'doctor', revision: 3, status: 'live', content, updatedAt: '2026-12-11' };
    const active = { ...live, id: 'v4', status: 'draft', revision: 4 };
    auth.useAuth.mockReturnValue({ user: { uid: 'admin' }, userProfile: { adminRole: 'super_admin' } });
    service.getById.mockResolvedValue(content);
    versions.history.mockResolvedValue({ active, live, versions: [active, live] });
    const get = vi.spyOn(xtaraApi, 'get').mockResolvedValue({ stamp: 'latest',
      rows: [{ id: 'doctor', title: 'Doctor', revision: 3, hidden: true, score: 55, required: [], fields: [] }] });
    try {
      render(<AdminContentEditorPage contentType="dream-careers" recordId="doctor" />);
      expect(await screen.findByText(/Version 4 · Unpublished v3/)).toBeVisible();
      expect(screen.queryByText(/Live v3/)).toBeNull();
    } finally { get.mockRestore(); }
  });

  it('opens the submitted revision and separates earlier previews from the active decision', async () => {
    const content = { ...createEmptyDreamCareer(), id: 'doctor', status: 'published', published: true };
    const live = { id: 'v1', recordId: 'doctor', revision: 1, status: 'live', content, updatedAt: '2026-12-11' };
    const active = { ...live, id: 'v2', revision: 2, status: 'inReview', content: { ...content, sourceIds: ['ref'] } };
    service.getById.mockImplementation(async id => id === 'ref' ? { id, label: 'Reference', status: 'published', published: true } : content);
    versions.history.mockResolvedValue({ active, live, versions: [active, live] });
    render(<AdminContentEditorPage contentType="dream-careers" recordId="doctor" />);
    await screen.findByRole('button', { name: 'View source' });
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Changes' }));
    expect(screen.queryByRole('tab', { name: 'Edit' })).toBeNull();
    expect(screen.getByText('Changes since revision 1')).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[1]);
    expect(screen.getByText(/Viewing revision 1/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'View source' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Return to revision 2' }));
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'View source' })).toBeEnabled();
  });

  it.each(['future-directions', 'dream-careers'])('reviews and publishes the source inline on %s without changing the version', async contentType => {
    const id = 'catalogue-source-' + 'b'.repeat(64);
    const content = { ...createEmptyDreamCareer(), id: 'arts', status: 'published', published: true };
    const draft = { id, label: 'Painting, Class IX', organization: 'CBSE', lastVerifiedAt: '2026-12-12',
      url: 'https://example.org/painting', status: 'draft', published: false, review: {}, version: 1 };
    const review = { reviewedAt: '2026-12-18', reviewedBy: 'reviewer' };
    const approved = { ...draft, status: 'inReview', review };
    const live = { id: 'v1', recordId: 'arts', revision: 1, status: 'live', content };
    const linked = contentType === 'dream-careers' ? { sourceIds: [id], regulation: { authoritySourceIds: [id] } } : {};
    const active = { ...live, id: 'v2', revision: 2, status: 'inReview', content: {
      ...content, ...linked, provenance: { sourceIds: [id] }, courseQueries: [],
    } };
    let current = draft;
    service.getById.mockImplementation(async key => key === id ? current : content);
    approval.approve.mockImplementation(async () => { current = approved; return { approved: [{ id, ...review }], failed: [] }; });
    service.publish.mockImplementation(async () => { current = { ...approved, version: 2, status: 'published', published: true }; });
    versions.history.mockResolvedValue({ active, live, versions: [active, live] });
    render(<AdminContentEditorPage contentType={contentType} recordId="arts" />);
    const trigger = await screen.findByRole('button', { name: 'Review source' });
    await waitFor(() => expect(trigger).toBeEnabled());
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Ask for changes' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Back to draft' })).toBeNull();
    expect(document.body.textContent).not.toContain(id);
    expect(document.body.textContent).not.toContain('[]');
    fireEvent.click(trigger);
    expect(screen.getByRole('link', { name: 'Open original' })).toHaveAttribute('href', draft.url);
    expect(screen.getByText('CBSE')).toBeVisible();
    expect(approval.approve).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Approve & publish source' }));
    await screen.findByText('Source published');
    expect(approval.approve).toHaveBeenCalledWith('career_sources', [id]);
    expect(service.publish).toHaveBeenCalledWith(id);
    expect(service.getById.mock.calls.filter(([key]) => key === id)).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(versions.action).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reads an existing draft without writing and keeps the selected language in Edit', async () => {
    const content = { ...createEmptyDreamCareer(), id: 'doctor', status: 'published', published: true };
    const translations = { en: { title: 'Doctor', summary: 'Medicine' }, ml: { title: 'ഡോക്ടർ', summary: 'ചികിത്സ' } };
    const active = { id: 'draft', recordId: 'doctor', revision: 2, status: 'draft', content: { ...content, translations } };
    service.getById.mockResolvedValue(content);
    versions.history.mockResolvedValue({ active, live: null, versions: [active] });
    render(<AdminContentEditorPage contentType="dream-careers" recordId="doctor" />);
    await screen.findByText('Medicine');
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.change(screen.getByLabelText('Content language'), { target: { value: 'ml' } });
    expect(screen.getByRole('heading', { name: 'ഡോക്ടർ' })).toBeVisible();
    expect(screen.getByText('ചികിത്സ')).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Edit' }));
    expect(screen.getByLabelText('Summary (required for approval)')).toHaveValue('ചികിത്സ');
    expect(versions.createDraft).not.toHaveBeenCalled();
    expect(versions.saveDraft).not.toHaveBeenCalled();
    expect(service.update).not.toHaveBeenCalled();
  });

  it('switches direction activities with the language without creating a version', async () => {
    service.getById.mockResolvedValue({ id: 'arts', slug: 'arts', status: 'published', published: true,
      translations: { en: { title: 'Arts', summary: 'Explore' }, ml: { title: 'കല', summary: 'വായിക്കുക' } },
      gradeGuidance: { en: { grade8: ['Draw'] }, ml: { grade8: ['വരയ്ക്കുക'] } },
    });
    render(<AdminContentEditorPage contentType="future-directions" recordId="arts" />);
    await screen.findByText('Draw');
    fireEvent.change(screen.getByLabelText('Content language'), { target: { value: 'ml' } });
    expect(screen.getByText('വരയ്ക്കുക')).toBeVisible();
    expect(screen.queryByText('Draw')).toBeNull();
    expect(versions.createDraft).not.toHaveBeenCalled();
  });

  it('opens a published record read-only and previews unsaved edits without submitting an older draft', async () => {
    const content = { ...createEmptyDreamCareer(), id: 'doctor', slug: 'doctor', status: 'published', published: true };
    const draft = { id: 'draft', recordId: 'doctor', revision: 2, status: 'draft', content };
    service.getById.mockResolvedValue(content);
    versions.createDraft.mockResolvedValue(draft);
    versions.history.mockResolvedValueOnce({ active: null, live: null, versions: [] })
      .mockResolvedValue({ active: draft, live: null, versions: [draft] });
    render(<AdminContentEditorPage contentType="dream-careers" recordId="doctor" />);
    await screen.findByRole('button', { name: 'Edit in draft' });
    expect(screen.queryByRole('tab', { name: 'Edit' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit in draft' }));
    fireEvent.change(await screen.findByLabelText('Summary'), { target: { value: 'Unsaved description' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Unsaved description');
    expect(screen.queryByRole('button', { name: 'Submit for review' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(versions.saveDraft).not.toHaveBeenCalled();
    expect(versions.action).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: 'Edit' }));
    expect(screen.getByLabelText('Summary')).toHaveValue('Unsaved description');
    versions.saveDraft.mockResolvedValue({ ...draft, lockVersion: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled());
    expect(versions.saveDraft).toHaveBeenCalledWith('dream_careers', 'doctor', draft,
      expect.objectContaining({ translations: expect.objectContaining({ en: expect.objectContaining({ summary: 'Unsaved description' }) }) }));
  });

  it('offers editing only after a reviewed direction has returned to draft', async () => {
    const content = { id: 'arts', slug: 'arts', status: 'published', published: true };
    const active = { id: 'v2', recordId: 'arts', revision: 2, status: 'approved', content };
    const draft = { ...active, status: 'draft' };
    service.getById.mockResolvedValue(content);
    versions.history.mockResolvedValueOnce({ active, live: null, versions: [active] })
      .mockResolvedValueOnce({ active: draft, live: null, versions: [draft] });
    versions.action.mockResolvedValue(draft);
    render(<AdminContentEditorPage contentType="future-directions" recordId="arts" />);
    await screen.findByRole('button', { name: 'Ask for changes' });
    expect(screen.queryByRole('button', { name: 'Promote to live' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    await screen.findByRole('button', { name: 'Back to draft' });
    expect(screen.queryByRole('tab', { name: 'Edit' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to draft' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm action' }));
    expect(await screen.findByRole('tab', { name: 'Edit' })).toHaveAttribute('aria-selected', 'true');
    expect(versions.action).toHaveBeenCalledWith('future_directions', 'arts', active, 'return-to-draft');
  });

  it('only approves the saved source preview and refuses changed URLs', async () => {
    const source = { id: 'source', slug: 'source', label: 'Source', url: 'https://example.org', organization: 'Test',
      version: 1, status: 'draft', published: false, lastVerifiedAt: '2026-12-11', review: {} };
    service.getById.mockResolvedValueOnce(source).mockResolvedValueOnce({ ...source, url: 'https://changed.example' });
    render(<AdminContentEditorPage contentType="career-sources" recordId="source" />);
    await screen.findByRole('button', { name: 'Approve' });
    fireEvent.click(screen.getByRole('tab', { name: 'Edit' }));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm action' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Source changed');
    expect(approval.approve).not.toHaveBeenCalled();
  });

  it('approves a source, then separately publishes and verifies the reviewed source', async () => {
    const source = { id: 'source', version: 1, label: 'Source', url: 'https://example.org', organization: 'Test',
      status: 'draft', published: false, lastVerifiedAt: '2026-12-11', review: {} };
    const reviewed = { ...source, status: 'inReview', review: { reviewedBy: 'reviewer', reviewedAt: '2026-12-11' } };
    service.getById.mockResolvedValueOnce(source).mockResolvedValueOnce(source).mockResolvedValueOnce(reviewed).mockResolvedValueOnce(reviewed)
      .mockResolvedValueOnce({ ...reviewed, version: 2, status: 'published', published: true });
    approval.approve.mockResolvedValue({ failed: [] });
    render(<AdminContentEditorPage contentType="career-sources" recordId="source" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm action' }));
    const publish = await screen.findByRole('button', { name: 'Publish source' });
    expect(service.publish).not.toHaveBeenCalled();
    fireEvent.click(publish);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm action' }));
    await screen.findByText('Source published and verified.');
    expect(service.publish).toHaveBeenCalledWith('source');
  });

  it('refreshes the evidence tab and edit state from a verified source save without approving the draft', async () => {
    auth.useAuth.mockReturnValue({ user: { uid: 'reviewer' }, userProfile: { adminRole: 'super_admin' } });
    const live = { ...createEmptyDreamCareer(), id: 'designer', status: 'published', published: true };
    const source = { id: 'example', label: 'Design handbook', organization: 'School', url: 'https://example.org/design', reviewStatus: 'pending' };
    const guide = {
      careerId: 'designer', schemaVersion: 1, locale: 'en', sources: [source],
      provenance: { sourceVersion: 'editor-123abcd-' + 'd'.repeat(64), sourceIds: ['example'] },
      aboutCareer: { whatYouDo: 'Study how people use screens.', whyItMatters: '', activities: [], dayInLife: [], earnings: [], notablePeople: [], relatedCareerIds: [] },
      howToGetThere: { subjects: [], educationRoutes: [], firstJobBridge: [], careerProgression: [], employerLinkIds: [], opportunityQuery: { careerId: 'designer' } },
      whatYouCanDoNow: { learningResourceIds: [], skills: [], tools: [], entranceExams: [], starterActivity: null }, additionalTopics: [],
    };
    const active = { id: 'v2', recordId: 'designer', collectionName: 'dream_careers', revision: 2, status: 'draft',
      lockVersion: 7, content: { ...live, studentGuide: guide } };
    const date = '2025-11-02T08:00:00.000Z';
    const updated = { ...guide, sources: [{ ...source, reviewStatus: 'reviewed', lastVerifiedAt: date }] };
    const saved = { ...active, updatedBy: 'reviewer', lockVersion: 8, content: { ...live, studentGuide: updated } };
    const snapshot = { versionId: 'v2', contentChecksum: 'digest', receipts: [], coverage: { complete: false, blockers: [] },
      allowedScopes: { grades: ['grade8'], locales: ['en'], jurisdictions: ['Kerala'] } };
    service.getById.mockResolvedValue(live);
    versions.history.mockResolvedValueOnce({ active, versions: [active] })
      .mockImplementationOnce((_type, _id, options) => {
        options.onServerDate(date);
        return { active, versions: [active] };
      }).mockResolvedValue({ active: saved, versions: [saved] });
    versions.saveDraft.mockResolvedValue(saved);
    evidence.getReviewSnapshot.mockResolvedValueOnce({ ...snapshot, ...active })
      .mockResolvedValue({ ...snapshot, ...saved, contentChecksum: 'saved' });
    render(<AdminContentEditorPage contentType="dream-careers" recordId="designer" />);
    await screen.findByRole('button', { name: 'Approve' });
    fireEvent.click(screen.getByRole('tab', { name: /Evidence/i }));
    const panel = within(await screen.findByRole('region', { name: 'Guide sources' }));
    fireEvent.click(panel.getByText('Design handbook · Pending'));
    fireEvent.click(panel.getByRole('link'));
    fireEvent.click(panel.getByRole('checkbox'));
    fireEvent.click(panel.getByRole('button', { name: 'Save source checks (1)' }));
    expect(await screen.findByText('Design handbook · Reviewed')).toBeVisible();
    expect(versions.saveDraft).toHaveBeenCalledWith('dream_careers', 'designer', active, saved.content, 'reviewer');
    expect(versions.action).not.toHaveBeenCalled();
    expect(evidence.recordReviewEvidence).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: 'Edit' }));
    expect(screen.getByText('Sources marked reviewed')).toBeInTheDocument();
  });

  it('uses the advanced receipt lock when approving the same content version', async () => {
    const live = { ...createEmptyDreamCareer(), id: 'doctor', status: 'published' as const, published: true };
    const version = { id: 'v2', collectionName: 'dream_careers', recordId: 'doctor', revision: 2, schemaVersion: 1, lockVersion: 2, status: 'inReview', content: live, basedOnVersionId: null, createdAt: '2026-11-02', createdBy: 'editor', updatedAt: '2026-11-02', updatedBy: 'editor' };
    const snapshot = { versionId: 'v2', lockVersion: 2, contentChecksum: 'digest', status: 'inReview', content: { ...live, studentGuide: { howToGetThere: { subjects: [{ guidance: 'Study maths.' }] }, sources: [{ id: 'source1', label: 'Career handbook', organization: 'Education Board', url: 'https://example.org', reviewStatus: 'reviewed' }] } }, receipts: [], coverage: { complete: false, blockers: [] }, allowedScopes: { grades: ['grade11'], locales: ['en'], jurisdictions: ['Kerala'] } };
    service.getById.mockResolvedValue(live);
    versions.history.mockResolvedValue({ active: version, live: null, versions: [version] });
    evidence.getReviewSnapshot.mockResolvedValue(snapshot);
    evidence.recordReviewEvidence.mockResolvedValue({ ...snapshot, lockVersion: 3 });
    versions.action.mockResolvedValue({ ...version, status: 'approved', lockVersion: 4 });
    render(<AdminContentEditorPage contentType="dream-careers" recordId="doctor" />);
    await screen.findByRole('button', { name: 'Approve' });
    fireEvent.click(screen.getByRole('tab', { name: 'Review evidence' }));
    fireEvent.change(screen.getByLabelText('Content version'), { target: { value: 'v2' } });
    await screen.findByText(/Saved version · In review/);
    fireEvent.click(screen.getByText('Record a review'));
    for (const label of ['Grade 11', 'English', 'Kerala']) fireEvent.click(screen.getByLabelText(label));
    fireEvent.click(screen.getByLabelText(/Study maths/));
    fireEvent.click(screen.getByLabelText(/Career handbook/));
    fireEvent.change(screen.getByLabelText(/Supported claims/), { target: { value: 'Checked claim' } });
    fireEvent.change(screen.getByLabelText(/Applicability rationale/), { target: { value: 'Applies to the selected scope.' } });
    fireEvent.click(screen.getByLabelText(/I reviewed this exact/));
    fireEvent.click(screen.getByRole('button', { name: 'Record review evidence' }));
    await screen.findByText(/Review evidence saved and verified/);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(versions.action).toHaveBeenCalledWith('dream_careers', 'doctor', expect.objectContaining({ id: 'v2', lockVersion: 3 }), 'approve', undefined));
  });

  it('opens a separate evidence tab and does not treat failed history as empty', async () => {
    service.getById.mockResolvedValue({ ...createEmptyDreamCareer(), id: 'doctor' });
    versions.history.mockRejectedValueOnce(new Error('Version history unavailable')).mockResolvedValueOnce({ live: null, active: null, versions: [] });
    render(<AdminContentEditorPage contentType="dream-careers" recordId="doctor" />);
    await waitFor(() => expect(versions.history).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('tab', { name: 'Review evidence' }));
    await screen.findByText('Version history unavailable');
    expect(screen.queryByText(/No saved versions/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry versions' }));
    await screen.findByText(/No saved versions/);
    expect(approval.approve).not.toHaveBeenCalled();
  });

  it('loads a routed record and switches between its edit and real preview', async () => {
    service.getById.mockResolvedValue(story);
    render(<AdminContentEditorPage contentType="stories" recordId="story-1" />);

    await screen.findByRole('heading', { name: 'A real story', level: 1 });
    expect(screen.getByRole('link', { name: 'Back to Stories' })).toHaveAttribute('href', '/admin/stories');
    expect(screen.getByRole('tab', { name: 'Edit' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }));
    expect(screen.getByText('This is the learner-facing story preview.')).toBeInTheDocument();
    expect(screen.getByText('software developer')).toBeInTheDocument();
  });

  it('creates a record, reads it back, and replaces the new URL with its stable detail URL', async () => {
    service.create.mockResolvedValue('story-1');
    service.getById.mockResolvedValue(story);
    render(<AdminContentEditorPage contentType="stories" recordId="new" />);

    expect(screen.getByRole('tab', { name: 'Preview' })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Enter story title'), { target: { value: 'A real story' } });
    fireEvent.change(screen.getByPlaceholderText('Enter story description'), { target: { value: 'Complete story content' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'A real story', description: 'Complete story content' })));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/admin/stories/story-1'));
    expect(screen.getByRole('tab', { name: 'Preview' })).toBeEnabled();
  });

  it('approves a Dream Career from its detail page and verifies persisted readback', async () => {
    const draft = {
      ...createEmptyDreamCareer(),
      id: 'approval-role',
      slug: 'approval-role',
      translations: {
        ...createEmptyDreamCareer().translations,
        en: { ...createEmptyDreamCareer().translations.en, title: 'Approval Career', summary: 'Ready for review.' },
      },
    };
    const approved = { ...draft, status: 'inReview' as const, inReview: true, review: { reviewedBy: 'admin-1', reviewedAt: '2026-08-03T08:00:00.000Z' } };
    service.getById.mockResolvedValueOnce(draft).mockResolvedValueOnce(approved);
    approval.approve.mockResolvedValue({ approved: [{ id: draft.id, reviewedBy: 'admin-1', reviewedAt: '2026-08-03T08:00:00.000Z' }], failed: [] });

    render(<AdminContentEditorPage contentType="dream-careers" recordId={draft.id} />);
    await screen.findByRole('heading', { name: 'Approval Career', level: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(approval.approve).toHaveBeenCalledWith('dream_careers', [draft.id]));
    expect(await screen.findByText('Approved and verified. This record is ready to publish.')).toBeInTheDocument();
    expect(screen.getAllByText('In review').length).toBeGreaterThan(0);
  });

  it.each([
    ['future-directions', 'future_directions', 'approve'],
    ['dream-careers', 'dream_careers', 'approve'],
    ['dream-careers', 'dream_careers', 'approve-english-guide'],
  ])('approves a saved %s draft in one click using the returned lock (%s, %s)', async (contentType, collectionName, action) => {
    auth.useAuth.mockReturnValue({ user: { uid: 'reviewer' }, userProfile: { adminRole: 'super_admin' } });
    const content = { ...createEmptyDreamCareer(), id: 'arts', status: 'published', published: true,
      ...(action === 'approve-english-guide' ? { studentGuide: {
        locale: 'en', sources: [], additionalTopics: [],
        whatYouCanDoNow: { learningResourceIds: [], skills: [], tools: [], entranceExams: [] },
        howToGetThere: { subjects: [], educationRoutes: [], firstJobBridge: [], careerProgression: [], employerLinkIds: [], opportunityQuery: { careerId: 'arts' } },
        aboutCareer: { whatYouDo: 'Draw', whyItMatters: 'Tell stories', activities: [], dayInLife: [], earnings: [], notablePeople: [], relatedCareerIds: [] },
        provenance: { sourceVersion: 'xtara-catalog:' + 'b'.repeat(40) + ':' + 'c'.repeat(64) } } } : {}) };
    const active = { id: 'v2', recordId: 'arts', collectionName, revision: 2, status: 'draft', lockVersion: 5, content };
    const review = { ...active, status: 'inReview', lockVersion: 6 };
    const approved = { ...review, status: 'approved', lockVersion: 7, approvedBy: 'reviewer' };
    service.getById.mockResolvedValue(content);
    versions.history.mockResolvedValueOnce({ active, versions: [active] }).mockResolvedValue({ active: approved, versions: [approved] });
    versions.action.mockResolvedValueOnce(review).mockResolvedValueOnce(approved);
    render(<AdminContentEditorPage contentType={contentType} recordId="arts" />);
    const button = await screen.findByRole('button', { name: action === 'approve' ? 'Approve' : 'Approve English guide' });
    expect(screen.queryByText('Submit for review')).toBeNull();
    expect(screen.queryByText('Back to draft')).toBeNull();
    fireEvent.click(button);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(await screen.findByText(/Version 2 approved/)).toBeVisible();
    expect(versions.action.mock.calls).toEqual([
      [collectionName, 'arts', active, 'submit', 'reviewer'],
      [collectionName, 'arts', review, action, 'reviewer'],
    ]);
    expect(versions.history).toHaveBeenCalledTimes(2);
  });

  it('shows missing translations after approval and stops publication before a failing write', async () => {
    const content = { ...createEmptyDreamCareer(), id: 'arts', status: 'published', published: true };
    const active = { id: 'v2', recordId: 'arts', collectionName: 'dream_careers', revision: 2, status: 'approved', lockVersion: 7, content };
    service.getById.mockResolvedValue(content);
    versions.history.mockResolvedValue({ active, versions: [active] });
    evidence.getReviewSnapshot.mockResolvedValue({ status: 'approved', lockVersion: 7, content,
      coverage: { complete: false, blockers: ['ml profile dailyWork.0 is missing', 'ml profile title is missing'] } });
    render(<AdminContentEditorPage contentType="dream-careers" recordId="arts" />);
    await screen.findByRole('button', { name: 'Ask for changes' });
    expect(screen.queryByRole('button', { name: 'Promote to live' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    await screen.findByText(/Complete the Malayalam text/);
    expect(screen.getByRole('button', { name: 'Promote to live' })).toBeDisabled();
    expect(screen.queryByText(/dailyWork/)).toBeNull();
    expect(versions.action).not.toHaveBeenCalled();
  });

  it.each(['editor', 'admin'])('keeps the submission flow for %s', async adminRole => {
    auth.useAuth.mockReturnValue({ userProfile: { adminRole } });
    const content = { ...createEmptyDreamCareer(), id: 'arts', status: 'published', published: true };
    const active = { id: 'v2', recordId: 'arts', revision: 2, status: 'draft', content };
    service.getById.mockResolvedValue(content);
    versions.history.mockResolvedValue({ active, versions: [active] });
    render(<AdminContentEditorPage contentType="future-directions" recordId="arts" />);
    expect(await screen.findByRole('button', { name: 'Submit for review' })).toBeEnabled();
    expect(screen.queryByText('Approve')).toBeNull();
  });

  it.each(['different version', 'wrong lock', 'interrupted', 'stale readback', 'evidence'])('handles a direct approval failure without publishing (%s)', async issue => {
    const content = { ...createEmptyDreamCareer(), id: 'arts', status: 'published', published: true };
    const draft = { id: 'v2', recordId: 'arts', collectionName: 'dream_careers', revision: 2, status: 'draft', lockVersion: 1, content };
    const review = { ...draft, status: 'inReview', lockVersion: 2 };
    const mismatch = issue === 'different version' || issue === 'wrong lock';
    const active = mismatch ? draft : review;
    service.getById.mockResolvedValue(content);
    versions.history.mockResolvedValueOnce({ active: draft, versions: [draft] }).mockResolvedValue({ active, versions: [active] });
    versions.action.mockResolvedValueOnce({ ...review, id: issue === 'different version' ? 'other' : review.id, lockVersion: issue === 'wrong lock' ? 3 : 2 });
    if (issue === 'stale readback') versions.action.mockResolvedValueOnce({ ...review, status: 'approved' });
    else versions.action.mockRejectedValueOnce(new Error(issue === 'evidence' ? 'Human review evidence incomplete: missing' : 'Interrupted'));
    evidence.getReviewSnapshot.mockRejectedValue(new Error('Evidence unavailable'));
    render(<AdminContentEditorPage contentType="dream-careers" recordId="arts" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await screen.findByText(mismatch ? /draft changed/ : issue === 'evidence' ? /Complete the missing/ : issue === 'stale readback' ? /Could not verify approval/ : 'Interrupted');
    expect(versions.action).toHaveBeenCalledTimes(mismatch ? 1 : 2);
    expect(screen.queryByText(/Version 2 approved/)).toBeNull();
    if (issue === 'evidence') expect(screen.getByLabelText('Content version')).toHaveValue('v2');
    if (issue === 'interrupted') {
      versions.action.mockResolvedValueOnce({ ...review, status: 'approved' });
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
      await waitFor(() => expect(versions.action.mock.calls.map(call => call[3])).toEqual(['submit', 'approve', 'approve']));
    }
  });

  it('shows the separate draft, review, approval, and live-promotion flow for a published career', async () => {
    auth.useAuth.mockReturnValue({ userProfile: { adminRole: 'admin' } });
    const live = {
      ...createEmptyDreamCareer(), id: 'versioned-role', slug: 'versioned-role',
      status: 'published' as const, published: true, draft: false,
      translations: {
        ...createEmptyDreamCareer().translations,
        en: { ...createEmptyDreamCareer().translations.en, title: 'Versioned Career', summary: 'Current live summary.' },
      },
    };
    const base = {
      id: 'dream_careers__versioned-role__v000002', schemaVersion: 1 as const,
      collectionName: 'dream_careers' as const, recordId: live.id, revision: 2,
      content: { ...live, status: 'draft', published: false, draft: true },
      basedOnVersionId: 'dream_careers__versioned-role__v000001',
      createdAt: '2026-08-23T08:00:00.000Z', createdBy: 'editor-1',
      updatedAt: '2026-08-23T08:00:00.000Z', updatedBy: 'editor-1',
    };
    const draft = { ...base, lockVersion: 1, status: 'draft' as const };
    const inReview = { ...draft, lockVersion: 2, status: 'inReview' as const };
    const approved = { ...inReview, lockVersion: 3, status: 'approved' as const };
    const promotedVersion = { ...approved, lockVersion: 4, status: 'live' as const };
    const promotedRecord = {
      ...live,
      version: 2,
      versionControl: { liveVersionId: promotedVersion.id, revision: promotedVersion.revision },
      translations: { ...live.translations, en: { ...live.translations.en, summary: 'Promoted summary.' } },
    };
    service.getById.mockResolvedValueOnce(live).mockResolvedValueOnce(promotedRecord);
    versions.createDraft.mockResolvedValue(draft);
    versions.action
      .mockResolvedValueOnce(inReview)
      .mockResolvedValueOnce(approved)
      .mockResolvedValueOnce(promotedVersion);
    versions.history
      .mockResolvedValueOnce({ live: null, active: null, versions: [] })
      .mockResolvedValueOnce({ live: null, active: draft, versions: [draft] })
      .mockResolvedValueOnce({ live: null, active: inReview, versions: [inReview] })
      .mockResolvedValueOnce({ live: null, active: approved, versions: [approved] })
      .mockResolvedValueOnce({ live: promotedVersion, active: null, versions: [promotedVersion] });

    render(<AdminContentEditorPage contentType="dream-careers" recordId={live.id} />);
    await screen.findByRole('heading', { name: 'Versioned Career', level: 1 });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit in draft' }));
    expect(await screen.findByRole('button', { name: 'Submit for review' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }));
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm action' }));
    await screen.findByRole('button', { name: 'Ask for changes' });
    expect(screen.queryByRole('button', { name: 'Promote to live' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    expect(await screen.findByRole('button', { name: 'Promote to live' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Promote to live' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Promote to live' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm action' }));

    expect(await screen.findByText('Version 2 is live and verified.')).toBeInTheDocument();
    expect(versions.action).toHaveBeenNthCalledWith(3, 'dream_careers', live.id, approved, 'promote');
    expect(service.update).not.toHaveBeenCalled();
  });

  it.each([
    ['a stale live version ID', { liveVersionId: 'dream_careers__versioned-role__v000001', revision: 2 }],
    ['a stale live revision', { liveVersionId: 'dream_careers__versioned-role__v000002', revision: 1 }],
    ['missing version metadata', undefined],
    ['malformed version metadata', []],
  ])('does not verify promotion when canonical readback has %s', async (_caseName, versionControl) => {
    const live = {
      ...createEmptyDreamCareer(), id: 'versioned-role', slug: 'versioned-role',
      status: 'published' as const, published: true, draft: false,
      translations: {
        ...createEmptyDreamCareer().translations,
        en: { ...createEmptyDreamCareer().translations.en, title: 'Versioned Career', summary: 'Current live summary.' },
      },
    };
    const approved = {
      id: 'dream_careers__versioned-role__v000002', schemaVersion: 1 as const,
      collectionName: 'dream_careers' as const, recordId: live.id, revision: 2, lockVersion: 3,
      status: 'approved' as const, content: { ...live, status: 'draft', published: false, draft: true },
      basedOnVersionId: 'dream_careers__versioned-role__v000001',
      createdAt: '2026-08-23T08:00:00.000Z', createdBy: 'editor-1',
      updatedAt: '2026-08-23T08:00:00.000Z', updatedBy: 'editor-1',
    };
    const promotedVersion = { ...approved, lockVersion: 4, status: 'live' as const };
    const canonical = {
      ...live,
      version: 2,
      ...(versionControl ? { versionControl } : {}),
    };
    service.getById.mockResolvedValueOnce(live).mockResolvedValueOnce(canonical);
    versions.action.mockResolvedValueOnce(promotedVersion);
    versions.history
      .mockResolvedValueOnce({ live: null, active: approved, versions: [approved] })
      .mockResolvedValueOnce({ live: promotedVersion, active: null, versions: [promotedVersion] });

    render(<AdminContentEditorPage contentType="dream-careers" recordId={live.id} />);
    await screen.findByRole('heading', { name: 'Versioned Career', level: 1 });
    await screen.findByRole('button', { name: 'Ask for changes' });
    expect(screen.queryByRole('button', { name: 'Promote to live' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Promote to live' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm action' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Promotion completed, but canonical live readback could not verify the promoted version.');
    expect(screen.queryByText('Version 2 is live and verified.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    expect(screen.queryByText('Live')).not.toBeInTheDocument();
  });

  it('does not verify promotion when canonical readback fails', async () => {
    const live = {
      ...createEmptyDreamCareer(), id: 'versioned-role', slug: 'versioned-role',
      status: 'published' as const, published: true, draft: false,
      translations: {
        ...createEmptyDreamCareer().translations,
        en: { ...createEmptyDreamCareer().translations.en, title: 'Versioned Career', summary: 'Current live summary.' },
      },
    };
    const approved = {
      id: 'dream_careers__versioned-role__v000002', schemaVersion: 1 as const,
      collectionName: 'dream_careers' as const, recordId: live.id, revision: 2, lockVersion: 3,
      status: 'approved' as const, content: { ...live, status: 'draft', published: false, draft: true },
      basedOnVersionId: 'dream_careers__versioned-role__v000001',
      createdAt: '2026-08-23T08:00:00.000Z', createdBy: 'editor-1',
      updatedAt: '2026-08-23T08:00:00.000Z', updatedBy: 'editor-1',
    };
    const promotedVersion = { ...approved, lockVersion: 4, status: 'live' as const };
    service.getById.mockResolvedValueOnce(live).mockRejectedValueOnce(new Error('Readback request failed'));
    versions.action.mockResolvedValueOnce(promotedVersion);
    versions.history.mockResolvedValueOnce({ live: null, active: approved, versions: [approved] });

    render(<AdminContentEditorPage contentType="dream-careers" recordId={live.id} />);
    await screen.findByRole('heading', { name: 'Versioned Career', level: 1 });
    await screen.findByRole('button', { name: 'Ask for changes' });
    expect(screen.queryByRole('button', { name: 'Promote to live' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Promote to live' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm action' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Promotion completed, but canonical live readback could not verify the promoted version.');
    expect(screen.queryByText('Version 2 is live and verified.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    expect(screen.queryByText('Live')).not.toBeInTheDocument();
  });
});
