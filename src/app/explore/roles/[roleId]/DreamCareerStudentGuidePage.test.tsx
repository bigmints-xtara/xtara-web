import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AppQueryProvider from '@/lib/query/query-client';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useParams, useSearchParams } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { XtaraApiError } from '@/lib/api/client';
import {
  createAreaDirectionPlan,
  saveDirectionPlan,
  toggleDreamCareer,
} from '@/lib/direction';
import type {
  CareerGuideQuestionId,
  DreamCareerStudentGuideResponse,
} from '@/types/dream-career-student-guide';

const mocks = vi.hoisted(() => ({
  mvp: false,
  getGuide: vi.fn(),
  getContext: vi.fn(),
  getDirection: vi.fn(),
  getExplorer: vi.fn(),
  getOverview: vi.fn(),
  saveDirection: vi.fn(),
  generateSlides: vi.fn(() => []),
  user: null as null | { uid: string; isAnonymous: boolean },
}));

vi.mock('@/lib/mvp-navigation', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/mvp-navigation')>(), get MVP_NAVIGATION_ENABLED() { return mocks.mvp; } }));
// Artwork transport is covered by CareerDirectionArtwork.test.tsx.
vi.mock('@/components/journey/DirectionImage', () => ({ default: () => null }));
vi.mock('@/components/Header', () => ({ default: () => <header>Header</header> }));
vi.mock('@/components/Footer', () => ({ default: () => <footer>Footer</footer> }));
vi.mock('@/components/career-path/SlideshowOverlay', () => ({ default: ({ isOpen }: { isOpen: boolean }) => isOpen ? <div>Career conversation</div> : null }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/i18n/language-provider', () => ({ useTranslations: () => ({ locale: 'en' }) }));
vi.mock('@/lib/dream-career-student-guide-api', () => ({
  getDreamCareerStudentGuide: mocks.getGuide,
  getDreamCareerStudentContext: mocks.getContext,
}));
vi.mock('@/lib/direction-api', () => ({
  getDirectionFromApi: mocks.getDirection,
  saveDirectionToApi: mocks.saveDirection,
}));
vi.mock('@/lib/career-overview-api', () => ({ getCareerOverview: mocks.getOverview }));
vi.mock('@/lib/career-explorer-api', () => ({ getCareerExplorer: mocks.getExplorer }));
vi.mock('@/lib/career-conversation-data', () => ({
  careerConversationFromGuides: mocks.generateSlides,
}));

import DreamCareerPage from './page';

function guideResponse(): DreamCareerStudentGuideResponse {
  const questionIds: CareerGuideQuestionId[] = [
    'whatYouDo', 'dayInLife', 'whyItMatters', 'earnings', 'notablePeople',
    'relatedCareers', 'subjects', 'educationRoutes', 'coursesAndColleges',
    'firstJobBridge', 'careerProgression', 'employers', 'opportunities',
    'learningResources', 'skills', 'tools', 'entranceExams', 'starterActivity',
  ];
  const coverageItems = questionIds.map((questionId) => ({
    questionId,
    chapter: (['whatYouDo', 'dayInLife', 'whyItMatters', 'earnings', 'notablePeople', 'relatedCareers'] as string[]).includes(questionId)
      ? 'aboutCareer' as const
      : (['subjects', 'educationRoutes', 'coursesAndColleges', 'firstJobBridge', 'careerProgression', 'employers', 'opportunities'] as string[]).includes(questionId)
        ? 'howToGetThere' as const
        : 'whatYouCanDoNow' as const,
    status: 'available' as const,
    itemCount: 1,
    evidence: { paths: [], sourceIds: ['source-one'] },
  }));
  return {
    career: {
      id: 'data-engineer',
      title: 'Data Engineer',
      summary: 'Builds dependable data systems that help people make better decisions.',
      primaryFutureDirectionId: 'technology',
      futureDirectionIds: ['technology'],
    },
    guide: {
      schemaVersion: 1,
      careerId: 'data-engineer',
      locale: 'en',
      aboutCareer: {
        whatYouDo: 'Designs and maintains reliable data systems.',
        activities: [{ id: 'activity-1', title: 'Design data flows', description: 'Plan dependable data movement.', sourceIds: ['source-one'] }],
        dayInLife: [],
        whyItMatters: 'Good data helps people make sound decisions.',
        earnings: [{ id: 'earning-1', careerStage: 'junior', geography: 'India', currency: 'INR', amountMin: 600000, amountMax: 900000, period: 'year', asOf: '2026-08-01', sourceIds: ['source-one'] }],
        notablePeople: [],
        relatedCareerIds: [],
      },
      howToGetThere: {
        subjects: [],
        educationRoutes: [{ id: 'route-1', routeType: 'degree', title: 'Computing degree', description: 'Study systems and databases.', courseConceptIds: [], sourceIds: ['source-one'] }],
        firstJobBridge: [],
        careerProgression: [],
        employerLinkIds: [],
        opportunityQuery: { careerId: 'data-engineer' },
      },
      whatYouCanDoNow: {
        learningResourceIds: [],
        skills: [{ skillId: 'skill-one', importance: 'core', howUsed: 'Break data problems into testable steps.', sourceIds: ['source-one'] }],
        tools: [],
        entranceExams: [],
        starterActivity: { id: 'starter-1', title: 'Clean a table', description: 'Find duplicate rows.', estimatedMinutes: 30, sourceIds: ['source-one'] },
      },
      additionalTopics: [],
      sources: [{ id: 'source-one', label: 'Career source', organization: 'Xtara Editorial', url: 'https://example.com/source', reviewStatus: 'reviewed' }],
      provenance: { sourceVersion: 'student-guide-v1', sourceIds: ['source-one'] },
    },
    resolved: {
      labels: { subjects: [], skills: [], occupationalTools: [] },
      relatedCareers: [],
      courseOptions: {
        status: 'available',
        items: [{ id: 'offering-1', courseConceptId: 'course-computing', courseTitle: 'BTech Computer Science', institution: { id: 'college-1', name: 'IIT Example' }, match: 'direct', releaseId: 'release-1' }],
      },
      employers: [], opportunities: [], learningResources: [],
    },
    coverage: {
      items: coverageItems,
      byQuestion: Object.fromEntries(coverageItems.map((item) => [item.questionId, item])) as unknown as DreamCareerStudentGuideResponse['coverage']['byQuestion'],
    },
    relationshipErrors: [],
  };
}

describe('Dream Career Student Guide page', () => {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); },
  };

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    mocks.mvp = false;
    mocks.getGuide.mockReset();
    mocks.getContext.mockReset();
    mocks.getDirection.mockReset();
    mocks.getExplorer.mockReset().mockResolvedValue({ careers: [], directions: [] });
    mocks.getOverview.mockReset().mockRejectedValue(new XtaraApiError('Not published', 404));
    mocks.saveDirection.mockReset();
    mocks.generateSlides.mockReset();
    mocks.generateSlides.mockReturnValue([]);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
    vi.mocked(useParams).mockReturnValue({ roleId: 'data-engineer' });
    mocks.user = null;
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as ReturnType<typeof useSearchParams>);
    mocks.getGuide.mockResolvedValue(guideResponse());
    mocks.getContext.mockResolvedValue({ careerId: 'data-engineer', saved: false, assessmentReasons: [], location: {} });
    mocks.getDirection.mockResolvedValue(null);
    mocks.saveDirection.mockRejectedValue(new Error('save not configured'));
    localStorage.clear();
  });

  function mountCareer() {
    return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><DreamCareerPage /></QueryClientProvider>);
  }

  it('returns to the selected API direction even when it is absent from bundled area copy', async () => {
    const response = guideResponse();
    response.career.futureDirectionIds = ['custom-api-direction'];
    response.career.primaryFutureDirectionId = 'custom-api-direction';
    mocks.getGuide.mockResolvedValue(response);
    saveDirectionPlan(toggleDreamCareer(createAreaDirectionPlan('custom-api-direction'), 'data-engineer'));
    mountCareer();
    await screen.findByRole('heading', { name: 'Data Engineer', level: 1 });
    expect(screen.getByRole('link', { name: /Back/ })).toHaveAttribute('href', '/assessment/careers/custom-api-direction');
    expect(screen.getByRole('button', { name: /Remove/ })).toBeInTheDocument();
  });

  it('does not add an unrelated career to an anonymous direction', async () => {
    saveDirectionPlan(createAreaDirectionPlan('unrelated-direction'));
    mountCareer();
    fireEvent.click(await screen.findByRole('button', { name: 'Choose this career' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Continue' })).not.toBeInTheDocument();
    expect(screen.queryByText('Selected')).not.toBeInTheDocument();
  });

  it('uses a simple overview without conversation or generic imagery when guide content is empty', async () => {
    const response = guideResponse();
    response.guide.aboutCareer.activities = [];
    response.guide.howToGetThere.educationRoutes = [];
    response.guide.whatYouCanDoNow.starterActivity = null;
    mocks.getGuide.mockResolvedValue(response);
    mountCareer();
    await screen.findByRole('heading', { name: 'Data Engineer', level: 1 });
    expect(screen.getByText('Career overview')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start Career Conversation' })).not.toBeInTheDocument();
    expect(document.querySelector('figure')).toBeNull();
    expect(screen.queryByText(/browser|draft/i)).not.toBeInTheDocument();
  });

  it('returns to Explore when opened from the catalogue', async () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=explore') as ReturnType<typeof useSearchParams>);
    saveDirectionPlan(createAreaDirectionPlan('technology'));
    mountCareer();
    await screen.findByRole('heading', { name: 'Data Engineer', level: 1 });
    expect(screen.getByRole('link', { name: /Back/ })).toHaveAttribute('href', '/explore');
  });

  it('keeps the MVP career page read-only, with no duplicate selection or continue controls', async () => {
    mocks.mvp = true;
    saveDirectionPlan(toggleDreamCareer(createAreaDirectionPlan('technology'), 'data-engineer'));
    mountCareer();
    await screen.findByRole('heading', { name: 'Data Engineer', level: 1 });
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Choose this career' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Continue' })).toBeNull();
    expect(screen.queryByText('Selected')).toBeNull();
    expect(screen.getByRole('link', { name: /Back/ })).toBeInTheDocument();
  });

  it('refreshes guide relationships with signed-in state and country context', async () => {
    mocks.user = { uid: 'student-1', isAnonymous: false };
    mocks.getContext.mockResolvedValue({ careerId: 'data-engineer', saved: false, assessmentReasons: [], location: { state: 'Kerala', country: 'India' } });
    mountCareer();
    await waitFor(() => expect(mocks.getGuide).toHaveBeenCalledWith('data-engineer', expect.objectContaining({ location: { state: 'Kerala', country: 'India' } })));
  });

  it('renders a public canonical guide without assessment or Future Direction state', async () => {
    mountCareer();

    expect(await screen.findByRole('heading', { name: 'Data Engineer', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About this career' })).toBeInTheDocument();
    expect(screen.getByText('Designs and maintains reliable data systems.')).toBeInTheDocument();
    expect(screen.queryByText('Choose this Career Direction')).not.toBeInTheDocument();
    expect(mocks.getGuide).toHaveBeenCalledWith('data-engineer', expect.objectContaining({ locale: 'en' }));
    expect(mocks.getContext).not.toHaveBeenCalled();
  });

  it('preserves save and career-conversation actions in the hero', async () => {
    mountCareer();

    expect(await screen.findByRole('button', { name: 'Choose this career' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start Career Conversation' }));
    expect(screen.getByText('Career conversation')).toBeInTheDocument();
  });

  it('keeps the public guide visible when optional signed-in context fails', async () => {
    mocks.user = { uid: 'student-1', isAnonymous: false };
    mocks.getContext.mockRejectedValue(new Error('context unavailable'));

    mountCareer();

    expect(await screen.findByRole('heading', { name: 'Data Engineer' })).toBeInTheDocument();
    expect(screen.getAllByText('Good data helps people make sound decisions.')).not.toHaveLength(0);
    await waitFor(() => expect(mocks.getContext).toHaveBeenCalledWith('data-engineer', expect.any(Object)));
  });

  it('keeps stale guide facts out of the hero and Career Conversation payload', async () => {
    const value = guideResponse();
    for (const questionId of ['whyItMatters', 'whatYouDo', 'earnings', 'educationRoutes', 'coursesAndColleges', 'starterActivity'] as CareerGuideQuestionId[]) {
      value.coverage.byQuestion[questionId].status = questionId === 'educationRoutes' ? 'missing' : 'stale';
      value.coverage.items.find((item) => item.questionId === questionId)!.status = value.coverage.byQuestion[questionId].status;
    }
    mocks.getGuide.mockResolvedValue(value);

    mountCareer();

    expect(await screen.findByRole('heading', { name: 'Data Engineer' })).toBeInTheDocument();
    expect(screen.queryByText('Good data helps people make sound decisions.')).not.toBeInTheDocument();
    expect(mocks.generateSlides).toHaveBeenLastCalledWith([value], 'en');
    // Coverage filtering is exercised against the actual mapper in career-conversation-data.test.ts.
  });

  it('ignores a delayed selection save after leaving the page', async () => {
    mocks.user = { uid: 'student-1', isAnonymous: false };
    const remote = createAreaDirectionPlan('technology');
    const saved = toggleDreamCareer(remote, 'data-engineer');
    mocks.getDirection.mockResolvedValue(remote);
    let resolveSave!: (value: typeof saved) => void;
    mocks.saveDirection.mockReturnValue(new Promise((resolve) => { resolveSave = resolve; }));
    const view = mountCareer();
    const add = await screen.findByRole('button', { name: 'Choose this career' });
    await waitFor(() => expect(mocks.getDirection).toHaveBeenCalledOnce());
    fireEvent.click(add);
    await waitFor(() => expect(mocks.saveDirection).toHaveBeenCalledOnce());
    view.unmount();
    await act(async () => resolveSave(saved));
    expect(mocks.getDirection).toHaveBeenCalledOnce();
    expect(mocks.getContext).toHaveBeenCalledOnce();
    expect(localStorage.getItem('xtara_my_direction_v1')).toBeNull();
  });

  it('derives signed-in mutations from the remote Direction plan and updates only after readback', async () => {
    mocks.user = { uid: 'student-1', isAnonymous: false };
    const response = guideResponse();
    response.career.futureDirectionIds = ['health', 'technology'];
    mocks.getGuide.mockResolvedValue(response);
    const remote = createAreaDirectionPlan('technology');
    const saved = toggleDreamCareer(remote, 'data-engineer');
    saveDirectionPlan(toggleDreamCareer(createAreaDirectionPlan('technology'), 'another-career'));
    mocks.getDirection.mockResolvedValueOnce(remote).mockResolvedValueOnce(saved);
    mocks.getContext
      .mockResolvedValueOnce({ careerId: 'data-engineer', saved: false, assessmentReasons: [], location: {} })
      .mockResolvedValueOnce({ careerId: 'data-engineer', saved: true, assessmentReasons: [], location: {} });
    let resolveSave!: (value: typeof saved) => void;
    mocks.saveDirection.mockReturnValue(new Promise((resolve) => { resolveSave = resolve; }));

    mountCareer();

    const add = await screen.findByRole('button', { name: 'Choose this career' });
    await waitFor(() => expect(mocks.getDirection).toHaveBeenCalledOnce());
    fireEvent.click(add);
    await waitFor(() => expect(mocks.saveDirection).toHaveBeenCalledWith(expect.objectContaining({
      areaId: 'technology',
      dreamCareerIds: ['data-engineer'],
    }), 'student-1'));
    expect(screen.getByRole('button', { name: 'Choose this career' })).toBeInTheDocument();

    resolveSave(saved);
    expect(await screen.findByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(mocks.getDirection).toHaveBeenCalledTimes(2);
    expect(mocks.getContext).toHaveBeenCalledTimes(2);
  });

  it('shows an honest unavailable state when no compatible signed-in Direction plan exists', async () => {
    mocks.user = { uid: 'student-1', isAnonymous: false };
    mocks.getDirection.mockResolvedValue(createAreaDirectionPlan('health'));

    mountCareer();

    fireEvent.click(await screen.findByRole('button', { name: 'Choose this career' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Saving is unavailable because this career does not match a saved Career Direction in your account.');
    expect(mocks.saveDirection).not.toHaveBeenCalled();
  });

  it('keeps signed-in save state unchanged and reports mutation failures', async () => {
    mocks.user = { uid: 'student-1', isAnonymous: false };
    mocks.getDirection.mockResolvedValue(createAreaDirectionPlan('technology'));
    mocks.saveDirection.mockRejectedValue(new Error('write failed'));

    mountCareer();

    fireEvent.click(await screen.findByRole('button', { name: 'Choose this career' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not update My Dream Careers. Your saved state has not changed.');
    expect(screen.getByRole('button', { name: 'Choose this career' })).toBeInTheDocument();
  });

  it('shows loading and an honest retryable guide error without legacy fallback content', async () => {
    mocks.getGuide.mockRejectedValueOnce(new Error('guide unavailable')).mockResolvedValueOnce(guideResponse());

    mountCareer();

    expect(screen.getByRole('status')).toHaveTextContent('Loading career guide');
    expect(await screen.findByRole('alert')).toHaveTextContent('This career guide is temporarily unavailable.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Data Engineer' })).toBeInTheDocument();
    expect(mocks.getGuide).toHaveBeenCalledTimes(2);
  });

  it('renders reviewed career identity and an honest guide-unavailable state for a missing-guide 404', async () => {
    mocks.getGuide.mockRejectedValue(new XtaraApiError(
      'Published Student Guide not found',
      404,
      'request-guide-missing',
      { career: { id: 'data-engineer', title: 'Data Engineer', summary: 'Reviewed career summary.', primaryFutureDirectionId: 'technology', futureDirectionIds: ['technology'] } },
    ));

    mountCareer();

    expect(await screen.findByRole('heading', { name: 'Data Engineer', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Reviewed career summary.')).toBeInTheDocument();
    expect(screen.getByText('Student Guide is not available for this career yet.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'About this career' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('links a saved pilot career to Study options even without a Student Guide', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'learner-1', isAnonymous: false };
    vi.mocked(useParams).mockReturnValue({ roleId: 'software-developer' });
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams({ from: 'dashboard' }) as ReturnType<typeof useSearchParams>);
    mocks.getGuide.mockRejectedValue(new XtaraApiError(
      'Published Student Guide not found',
      404,
      undefined,
      { career: {
        id: 'software-developer',
        title: 'Software Engineering',
        summary: 'Build dependable software.',
        primaryFutureDirectionId: 'technology',
        futureDirectionIds: ['technology'],
      } },
    ));
    mountCareer();
    const link = await screen.findByRole('link', { name: 'Find courses and colleges' });
    const url = new URL(link.getAttribute('href')!, window.location.origin);
    expect(url.pathname).toBe('/explore/roles/software-developer/study-options');
    expect(url.searchParams.get('returnTo')).toBe('/dream-careers/software-developer?from=dashboard#career-study');
  });

  it('offers the generic study route for an anonymously viewed, server-enabled career', async () => {
    mocks.mvp = true;
    mocks.getExplorer.mockResolvedValue({ careers: [{ id: 'data-engineer', studyOptionsBrowse: true }] });
    mountCareer();
    const link = await screen.findByRole('link', { name: 'Find courses and colleges' });
    expect(new URL(link.getAttribute('href')!, location.origin).pathname).toBe('/explore/roles/data-engineer/study-options');
    expect(mocks.getContext).not.toHaveBeenCalled();
  });

  it('refetches a fresh saved screen when the cached guide belongs to a different grade', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'fixture', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    const doc = { schemaVersion: 1, careerId: 'data-engineer', locale: 'en', grade: 'grade9',
      englishFallback: false, title: 'Restored screen', summary: 'Fixture',
      sections: [{ id: 'work', title: 'Work', blocks: [{ kind: 'text', text: 'Work example' }] }] };
    const gradeScope = { grade: doc.grade, subjectIds: ['lang'], excludedSourceIds: [] };
    mocks.getContext.mockResolvedValue({ careerId: doc.careerId, saved: true, grade: doc.grade, location: {} });
    mocks.getGuide.mockResolvedValue({ ...guideResponse(), gradeScope, screen: doc });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const key = ['career-guide', doc.careerId, doc.locale, 'screen', doc.grade, '', '', '', 'fixture'];
    client.setQueryData(key, { ...guideResponse(), gradeScope: { ...gradeScope, grade: 'grade8' },
      screen: { ...doc, title: 'Invalid grade' } });
    render(<QueryClientProvider client={client}><DreamCareerPage /></QueryClientProvider>);
    await screen.findByRole('heading', { name: doc.title, level: 1 });
    expect(screen.queryByText('Invalid grade')).toBeNull();
    expect(mocks.getGuide).toHaveBeenCalledTimes(1);
    expect(mocks.getGuide).toHaveBeenCalledWith(doc.careerId, expect.objectContaining({ grade: doc.grade, screen: true }));
    expect(client.getQueryData(key)).toMatchObject({ gradeScope, screen: doc });
  });

  it.each(['context', 'guide'])('rechecks a graded Study screen from the %s before showing it again', async source => {
    mocks.mvp = true;
    mocks.user = { uid: 'fixture', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    const context = { careerId: 'data-engineer', saved: true, grade: 'grade11', location: {} };
    const document = (text: string) => ({
      schemaVersion: 1, careerId: context.careerId, locale: 'en', grade: context.grade, englishFallback: false,
      title: 'Data Engineer', summary: 'Career summary',
      tabs: [{ id: 'overview', title: 'Overview', sectionIds: ['work'] }, { id: 'study', title: 'Study', sectionIds: ['study'] }],
      sections: [
        { id: 'work', title: 'Work', blocks: [{ kind: 'text', text: 'Work example' }] },
        { id: 'study', title: 'Study routes', blocks: [{ kind: 'text', text }] },
      ],
    });
    const old = document('Previous exercise');
    const current = document('Current exercise');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 300_000 } } });
    const open = () => render(<QueryClientProvider client={client}><DreamCareerPage /></QueryClientProvider>);
    const fromContext = source === 'context';
    const answer = (screen: typeof old) => fromContext ? { ...context, screen } : context;
    mocks.getContext.mockResolvedValueOnce(answer(old));
    mocks.getGuide.mockResolvedValueOnce({ ...guideResponse(), screen: old });
    const first = open();
    fireEvent.keyDown(await screen.findByRole('tab', { name: 'Study' }), { key: 'Enter' });
    expect(await screen.findByText('Previous exercise')).toBeVisible();
    first.unmount();

    // Access can change before either cache expires, even for the same student and grade.
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    mocks.getContext.mockImplementationOnce(async () => { await pending; return answer(current); });
    mocks.getGuide.mockResolvedValueOnce({ ...guideResponse(), screen: current });
    open();
    expect(screen.queryByRole('tab', { name: 'Study' })).toBeNull();
    expect(screen.queryByText('Previous exercise')).toBeNull();
    await act(async () => { release(); await pending; });
    expect(await screen.findByText('Current exercise')).toBeVisible();
    expect(mocks.getContext).toHaveBeenCalledTimes(2);
    expect(mocks.getGuide).toHaveBeenCalledTimes(fromContext ? 0 : 2);

    // A second read can also be triggered without unmounting the current Study tab.
    let finish!: () => void;
    const refresh = new Promise<void>(resolve => { finish = resolve; });
    const latest = document('Updated exercise');
    mocks.getContext.mockImplementationOnce(async () => {
      if (fromContext) await refresh;
      return answer(latest);
    });
    mocks.getGuide.mockImplementationOnce(async () => { await refresh; return { ...guideResponse(), screen: latest }; });
    act(() => { void client.invalidateQueries({ queryKey: ['saved-career-context'] }); });
    await waitFor(() => expect(fromContext ? mocks.getContext : mocks.getGuide).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByText('Current exercise')).toBeNull());
    await act(async () => { finish(); await refresh; });
    expect(await screen.findByText('Updated exercise')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Study', selected: true })).toBeVisible();
  });

  it('offers retry while a graded context is paused and recovers on reconnect', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'fixture', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const context = { careerId: 'data-engineer', saved: true, grade: 'grade11', location: {} };
    const doc = { schemaVersion: 1, careerId: context.careerId, locale: 'en', grade: context.grade,
      englishFallback: false, title: 'Restored screen', summary: 'Fixture',
      sections: [{ id: 'study', title: 'Study', blocks: [{ kind: 'text', text: 'Study example' }] }] };
    client.setQueryData(['saved-career-context', 'fixture', context.careerId, 'en'],
      { ...context, screen: { ...doc, title: 'Expired screen' } });
    mocks.getContext.mockResolvedValue({ ...context, screen: doc });
    onlineManager.setOnline(false);
    try {
      render(<QueryClientProvider client={client}><DreamCareerPage /></QueryClientProvider>);
      expect(await screen.findByRole('alert')).toBeVisible();
      expect(screen.queryByText('Expired screen')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
      expect(mocks.getContext).not.toHaveBeenCalled();
      act(() => onlineManager.setOnline(true));
      expect(await screen.findByRole('heading', { name: doc.title, level: 1 })).toBeVisible();
      expect(mocks.getContext).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('lets students retry if they go offline between context and the separate Study request', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'fixture', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    const context = { careerId: 'data-engineer', saved: true, grade: 'grade11', location: {} };
    const doc = { schemaVersion: 1, careerId: context.careerId, locale: 'en', grade: context.grade,
      englishFallback: false, title: 'Fresh document', summary: 'Fixture',
      sections: [{ id: 'study', title: 'Study', blocks: [{ kind: 'text', text: 'Study example' }] }] };
    mocks.getContext.mockImplementation(async () => {
      onlineManager.setOnline(false);
      return context;
    });
    mocks.getGuide.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ...guideResponse(), screen: doc });
    try {
      mountCareer();
      expect(await screen.findByRole('alert')).toBeVisible();
      expect(mocks.getGuide).toHaveBeenCalledTimes(1);
      act(() => onlineManager.setOnline(true));
      fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
      expect(await screen.findByRole('heading', { name: doc.title, level: 1 })).toBeVisible();
      expect(mocks.getGuide).toHaveBeenCalledTimes(2);
      expect(mocks.getContext).toHaveBeenCalledTimes(1);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it.each(['wrong grade', 'older guide'])('recovers on reopening after receiving %s', async kind => {
    mocks.mvp = true;
    mocks.user = { uid: 'fixture', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    const doc = { schemaVersion: 1, careerId: 'data-engineer', locale: 'en', grade: 'grade10',
      englishFallback: false, title: 'Restored screen', summary: 'Fixture',
      sections: [{ id: 'work', title: 'Work', blocks: [{ kind: 'text', text: 'A single route' }] }] };
    mocks.getContext.mockResolvedValue({ careerId: doc.careerId, saved: true, grade: doc.grade, location: {},
      screen: kind === 'wrong grade' ? { ...doc, title: 'Invalid screen', grade: 'grade9' } : undefined });
    mocks.getGuide.mockResolvedValueOnce(guideResponse()).mockResolvedValue({ ...guideResponse(), screen: doc });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const open = () => render(<QueryClientProvider client={client}><DreamCareerPage /></QueryClientProvider>);
    const first = open();
    await screen.findByRole('heading', { name: 'Data Engineer', level: 1 });
    expect(screen.queryByText('Invalid screen')).toBeNull();
    first.unmount();
    const second = open();
    await screen.findByRole('heading', { name: doc.title, level: 1 });
    second.unmount();
    open();
    await screen.findByRole('heading', { name: doc.title, level: 1 });
    expect(mocks.getGuide).toHaveBeenCalledTimes(2);
    expect(mocks.getGuide).toHaveBeenLastCalledWith(doc.careerId, expect.objectContaining({ grade: doc.grade, screen: true }));
  });

  it('uses only the public document after a saved context without a screen and refreshes that document on retry', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'fixture', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    mocks.getContext.mockResolvedValue({ careerId: 'data-engineer', saved: true, grade: 'grade10', location: {} });
    const sample = { schemaVersion: 1, careerId: 'data-engineer', title: 'Data Engineer', summary: 'Career summary', locale: 'en',
      grade: 'grade10', englishFallback: false,
      tabs: [{ id: 'overview', title: 'Overview', sectionIds: ['work'] }, { id: 'study', title: 'Study', sectionIds: ['study'] }],
    };
    const work = { id: 'work', title: 'Work', blocks: [{ kind: 'text', text: 'Work example' }] };
    const document = (blocks: unknown[]) => ({ ...guideResponse(), screen: { ...sample, sections: [work, { id: 'study', title: 'Study routes', blocks }] } });
    mocks.getGuide.mockResolvedValueOnce(document([{ kind: 'action', action: 'retry', label: 'Retry the guide' }]))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(document([{ kind: 'text', text: 'A single route' }]));
    mountCareer();
    fireEvent.keyDown(await screen.findByRole('tab', { name: 'Study' }), { key: 'Enter' });
    const retry = await screen.findByRole('button', { name: 'Retry the guide' });
    await act(async () => { fireEvent.click(retry); });
    expect(mocks.getGuide).toHaveBeenCalledTimes(2);
    expect(retry).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Study' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(retry);
    expect(await screen.findByText('A single route')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Study' })).toHaveAttribute('aria-selected', 'true');
    expect(mocks.getContext).toHaveBeenCalledTimes(1);
    expect(mocks.getGuide).toHaveBeenCalledTimes(3);
    expect(mocks.getGuide).toHaveBeenCalledWith('data-engineer', expect.objectContaining({ grade: 'grade10', screen: true }));
    expect(mocks.getOverview).not.toHaveBeenCalled();
  });

  it('uses the authenticated panel order and study actions without fetching legacy editorial sources', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'student-1', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    mocks.getContext.mockResolvedValue({
      saved: true, careerId: 'data-engineer', location: {}, assessmentReasons: [],
      screen: { schemaVersion: 1, careerId: 'data-engineer', locale: 'en', title: 'Shared career title',
        summary: 'Shared introduction', englishFallback: false, tabs: [
          { id: 'overview', title: 'Career overview', sectionIds: ['work'] },
          { id: 'study', title: 'Educational options', sectionIds: ['study', 'colleges'] },
        ], sections: [
          { id: 'colleges', title: 'Nearby programmes', blocks: [{ kind: 'action', action: 'all_states', label: 'Broaden location' }] },
          { id: 'work', title: 'What engineers do', blocks: [{ kind: 'list', items: ['Design data flows'] }] },
          { id: 'future-topic', title: 'Additional reviewed topic', blocks: [{ kind: 'text', text: 'New material' }] },
          { id: 'study', title: 'School preparation', blocks: [{ kind: 'heading', text: 'Your stage', phase: 'afterGrade10', current: true }] },
        ] },
    });
    mountCareer();
    await screen.findByRole('heading', { name: 'Shared career title', level: 1 });
    expect(screen.getByRole('link', { name: 'My Direction' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getAllByRole('heading', { level: 2 }).map(el => el.textContent)).toEqual(['What engineers do', 'Additional reviewed topic']);
    expect(screen.getByRole('tabpanel', { name: 'Career overview' })).toBeVisible();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Educational options' }), { key: 'Enter' });
    expect(screen.getAllByRole('heading', { level: 2 }).map(el => el.textContent)).toEqual(['School preparation', 'Nearby programmes']);
    expect(screen.getByRole('heading', { name: 'Your stage' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('link', { name: 'Broaden location' }).getAttribute('href')).toContain('state=all');
    expect(mocks.getContext).toHaveBeenCalledWith('data-engineer', expect.objectContaining({ screenLocale: 'en', expectedUserId: 'student-1' }));
    expect(mocks.getGuide).not.toHaveBeenCalled();
    expect(mocks.getOverview).not.toHaveBeenCalled();
    expect(mocks.getDirection).not.toHaveBeenCalled();
  });

  it('renders old-screen catalogue art and specialty links once, then refreshes only account data after a write', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'first-learner', isAnonymous: false };
    vi.mocked(useParams).mockReturnValue({ roleId: 'doctor' });
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    const medicalArt = { url: 'https://xtara.ai/medicine.webp', alt: 'Reviewed Medicine scene' };
    const childArt = { url: 'https://xtara.ai/cardiology.webp', alt: 'Reviewed cardiology scene' };
    const work = [{ kind: 'heading', text: 'Specializations' }, { kind: 'list', items: ['Cardiology'] },
      { kind: 'heading', text: 'Daily work' }, { kind: 'list', items: ['Assess symptoms'] }];
    mocks.getContext.mockResolvedValue({ careerId: 'doctor', saved: true, location: {}, screen: {
      schemaVersion: 1, careerId: 'doctor', title: 'Medicine', summary: 'Medical work', locale: 'en', englishFallback: false,
      sections: [{ id: 'work', title: 'The work', blocks: work }],
    } });
    mocks.getExplorer.mockResolvedValue({ careers: [
      { id: 'doctor', title: 'Medicine', illustration: medicalArt, specializationIds: ['cardiologist', 'surgeon'] },
      { id: 'cardiologist', title: 'Cardiology', summary: 'Heart medicine', illustration: childArt },
      { id: 'surgeon', title: 'General Surgery', summary: 'Surgical care' },
    ] });
    const view = render(<AppQueryProvider><DreamCareerPage /></AppQueryProvider>);
    const tab = await screen.findByRole('tab', { name: 'Specializations' });
    expect(screen.getByRole('img', { name: medicalArt.alt })).toHaveAttribute('src', medicalArt.url);
    expect(screen.queryByRole('heading', { name: 'Specializations' })).toBeNull();
    expect(screen.getByText('Assess symptoms')).toBeVisible();
    fireEvent.keyDown(tab, { key: 'Enter' });
    const choice = screen.getByRole('link', { name: 'Cardiology Heart medicine' });
    expect(choice).toHaveAttribute('href', '/explore?career=cardiologist&step=work');
    expect(choice.querySelector('img')).toHaveAttribute('src', childArt.url);
    const textChoice = screen.getByRole('link', { name: 'General Surgery Surgical care' });
    expect(textChoice.querySelector('img')).toBeNull();
    expect(textChoice).toHaveAttribute('href', '/explore?career=surgeon&step=work');
    view.rerender(<AppQueryProvider><div /></AppQueryProvider>);
    view.rerender(<AppQueryProvider><DreamCareerPage /></AppQueryProvider>);
    await screen.findByRole('tab', { name: 'Specializations' });
    expect(mocks.getExplorer).toHaveBeenCalledTimes(1);
    expect(mocks.getContext).toHaveBeenCalledTimes(1);
    act(() => { window.dispatchEvent(new Event('xtara:learner-write')); });
    await waitFor(() => expect(mocks.getContext).toHaveBeenCalledTimes(2));
    expect(mocks.getExplorer).toHaveBeenCalledTimes(1);
    mocks.user = { uid: 'second-learner', isAnonymous: false };
    view.rerender(<AppQueryProvider><DreamCareerPage /></AppQueryProvider>);
    await waitFor(() => expect(mocks.getContext).toHaveBeenCalledWith('doctor', expect.objectContaining({ expectedUserId: 'second-learner' })));
  });

  it('uses canonical career art and the three server tabs without downloading another catalogue', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'learner', isAnonymous: false };
    vi.mocked(useParams).mockReturnValue({ roleId: 'doctor' });
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    const art = { url: 'https://xtara.ai/reviewed.webp', alt: 'Published illustration' };
    mocks.getContext.mockResolvedValue({ careerId: 'doctor', saved: true, location: {}, screen: {
      schemaVersion: 1, careerId: 'doctor', title: 'Medicine', summary: 'Medical work', locale: 'en', englishFallback: false, illustration: art,
      tabs: [{ id: 'overview', title: 'Overview', sectionIds: ['work'] }, { id: 'study', title: 'Study & colleges', sectionIds: ['colleges'] },
        { id: 'specializations', title: 'Clinical specialties', sectionIds: ['specializations'] }],
      sections: [{ id: 'work', title: 'Daily work', blocks: [] }, { id: 'colleges', title: 'Colleges', blocks: [] },
        { id: 'specializations', title: 'Clinical specialties', blocks: [{ kind: 'specializations', items: [{ id: 'child-id', title: 'Reviewed child', overview: 'A published description.' }] }] }],
    } });
    mountCareer();
    const tab = await screen.findByRole('tab', { name: 'Clinical specialties' });
    expect(screen.getByRole('img', { name: art.alt })).toHaveAttribute('src', art.url);
    fireEvent.keyDown(tab, { key: 'Enter' });
    expect(screen.getByRole('link', { name: /Reviewed child/ })).toHaveAttribute('href', '/explore?career=child-id&step=work');
    expect(mocks.getExplorer).not.toHaveBeenCalled();
  });

  it('opens a reviewed offering from a saved career even when its overview is unpublished', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'learner-1', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams({ from: 'dashboard' }) as ReturnType<typeof useSearchParams>);
    const guide = guideResponse();
    guide.guide.aboutCareer.whatYouDo = guide.career.summary;
    mocks.getGuide.mockResolvedValue(guide);
    mocks.getContext.mockResolvedValue({
      careerId: 'data-engineer', saved: true, location: {}, study: { status: 'available', browse: true, offerings: [{
        offeringId: 'offer-10', institutionId: 'institute-7', title: 'Data engineering programme', institutionName: 'Sample Institute',
        city: 'Kochi', state: 'Kerala', match: 'adjacent',
      }] },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={client}><DreamCareerPage /></QueryClientProvider>);
    fireEvent.keyDown(await screen.findByRole('tab', { name: 'Study & colleges' }), { key: 'Enter' });
    const link = await screen.findByRole('link', { name: /Data engineering programme.*Sample Institute.*Related study route/ });
    const target = new URL(link.getAttribute('href')!, window.location.origin);
    expect(target.pathname).toBe('/colleges/institute-7');
    expect(target.searchParams.get('offeringId')).toBe('offer-10');
    expect(target.searchParams.get('returnTo')).toBe('/dream-careers/data-engineer?from=dashboard#study-offering-offer-10');
    expect(screen.getByRole('link', { name: 'Find courses and colleges' })).toHaveAttribute('href', expect.stringContaining('/data-engineer/study-options?'));
    expect(screen.getAllByText(guide.career.summary)).toHaveLength(1);
  });

  it('keeps standalone Study through failures and adopts the whole verified screen on retry', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'fixture', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('from=dashboard') as ReturnType<typeof useSearchParams>);
    mocks.getContext.mockResolvedValue({ careerId: 'data-engineer', saved: true, grade: 'grade9', location: {} });
    const guide = guideResponse();
    const binding = { schemaVersion: 1, careerId: guide.career.id, grade: 'grade9', locale: 'en',
      sourceVersion: guide.guide.provenance.sourceVersion, guideSha256: '1'.repeat(64), decisionSha256: '2'.repeat(64),
      screenSha256: '3'.repeat(64), compositionId: '4'.repeat(64) };
    const doc = { schemaVersion: 1, careerId: guide.career.id, locale: 'en', grade: 'grade9',
      title: 'Data Engineer', summary: 'Data', englishFallback: false, sections: [
        { id:'work',title:'Work',blocks:[{kind:'text',text:'Design data flows.'}] },
        { id:'study',title:'Routes',blocks:[{kind:'text', text:'Study databases.'}, {kind:'text',text:'Study architecture.'}] },
      ] };
    mocks.getGuide.mockResolvedValueOnce(guide).mockRejectedValueOnce(new XtaraApiError('missing',404))
      .mockResolvedValueOnce({...guide,screen:doc})
      .mockResolvedValueOnce({...guide,screen:{...doc,binding:{...binding,sourceVersion:'older'}}})
      .mockResolvedValueOnce({...guide,screen:{...doc,binding}});
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><DreamCareerPage /></QueryClientProvider>);
    fireEvent.keyDown(await screen.findByRole('tab',{name:/Study/}),{key:'Enter'});
    const retry = await screen.findByRole('button',{name:'Retry study options'});
    for(let i=0;i<4;i++){
      expect(screen.getAllByText('Study systems and databases.')).toHaveLength(1);
      expect(screen.queryByText('Study architecture.')).toBeNull();
      fireEvent.click(retry);
      await waitFor(()=>expect(mocks.getGuide).toHaveBeenCalledTimes(i+2));
      if(i<3)await waitFor(()=>expect(retry).not.toHaveAttribute('aria-busy','true'));
    }
    expect(await screen.findByText('Study databases.')).toBeVisible();
    expect(screen.getByText('Study architecture.')).toBeVisible();
    expect(screen.queryByText('Study systems and databases.')).toBeNull();
    expect(screen.getByRole('tab',{name:/Study/,selected:true})).toBeVisible();
    expect(client.getQueryData(['career-guide',guide.career.id,'en','screen','grade9','','','','fixture']))
      .toMatchObject({screen:{binding}});
  });

  it('retains the guide and offers retry after a failed college lookup', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'learner-1', isAnonymous: false };
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams({ from: 'dashboard' }) as ReturnType<typeof useSearchParams>);
    mocks.getContext.mockResolvedValueOnce({ careerId: 'data-engineer', saved: true, location: {}, study: {
      status: 'temporarily_unavailable', browse: false, offerings: [],
    } }).mockResolvedValue({ careerId: 'data-engineer', saved: true, location: {}, study: { status: 'no_reviewed_mapping', browse: false, offerings: [] } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={client}><DreamCareerPage /></QueryClientProvider>);
    fireEvent.keyDown(await screen.findByRole('tab', { name: 'Study & colleges' }), { key: 'Enter' });
    expect(await screen.findByText(/Study options are temporarily unavailable/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('We haven’t verified any college programmes for this career yet.')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Data Engineer', level: 1 })).toBeVisible();
  });

  it('opens the published design specialization from its saved parent career', async () => {
    mocks.mvp = true;
    mocks.user = { uid: 'learner-1', isAnonymous: false };
    vi.mocked(useParams).mockReturnValue({ roleId: 'designer' });
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams({ from: 'dashboard' }) as ReturnType<typeof useSearchParams>);
    mocks.getGuide.mockRejectedValue(new XtaraApiError(
      'Published Student Guide not found',
      404,
      undefined,
      { career: {
        id: 'designer',
        title: 'Design',
        summary: 'Design experiences and products.',
        primaryFutureDirectionId: 'technology',
        futureDirectionIds: ['technology'],
      } },
    ));
    mocks.getExplorer.mockResolvedValue({
      careers: [
        { id: 'designer', specializationIds: ['ux-designer'] },
        { id: 'ux-designer', title: 'Digital Experience and Interface Design' },
      ],
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={client}><DreamCareerPage /></QueryClientProvider>);
    const link = await screen.findByRole('link', { name: /Digital Experience and Interface Design/ });
    const url = new URL(link.getAttribute('href')!, window.location.origin);
    expect(url.pathname).toBe('/explore/roles/ux-designer/study-options');
    expect(url.searchParams.get('returnTo')).toBe('/dream-careers/designer?from=dashboard#career-study');
  });

  it('retries and replaces only the failed relationship subsection', async () => {
    const initial = guideResponse();
    initial.relationshipErrors = [{ subsection: 'opportunities', code: 'temporarily_unavailable', retryable: true }];
    const retried = guideResponse();
    retried.guide.aboutCareer.whatYouDo = 'This unrelated replacement must not overwrite the reader.';
    retried.resolved.opportunities = [{
      id: 'opportunity-1',
      providerId: 'provider-1',
      providerName: 'Learning Lab',
      title: 'Data engineering internship',
      kind: 'internship',
      opensAt: '2026-08-01T00:00:00Z',
      closesAt: '2026-09-01T00:00:00Z',
    }];
    mocks.getGuide.mockResolvedValueOnce(initial).mockResolvedValueOnce(retried);

    mountCareer();

    expect(await screen.findByRole('heading', { name: 'Where can I get work experience?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry where can I get work experience?' }));
    expect(await screen.findByText('Data engineering internship')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What will I do?' })).toBeInTheDocument();
    expect(screen.getByText('Designs and maintains reliable data systems.')).toBeInTheDocument();
    expect(screen.queryByText('This unrelated replacement must not overwrite the reader.')).not.toBeInTheDocument();
  });
});
