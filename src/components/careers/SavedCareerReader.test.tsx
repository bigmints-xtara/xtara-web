import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Locale } from '@/i18n/config';
import { getCareerOverview } from '@/lib/career-overview-api';
import type { CareerOverview } from '@/types/career-overview';
import SavedCareerReader from './SavedCareerReader';
import SavedCareerSections from './SavedCareerSections';
import { savedCareerCopy } from './saved-career-copy';

vi.mock('@/lib/career-overview-api', () => ({ getCareerOverview: vi.fn() }));

beforeEach(() => window.history.replaceState(null, '', '/'));

const education = [{ id: 'additional-path-legacy-entry-routes', title: 'Ways to enter', content: <p>Published entry example</p> }];

it.each(['en', 'hi', 'ml', 'ta'] as Locale[])('uses the requested %s layout, language and reviewed study stages', async locale => {
  const copy = savedCareerCopy[locale];
  const overview: CareerOverview = {
    schemaVersion: 1, id: 'software-developer', title: 'Software Engineering', overview: 'Software work', locale,
    translationFallback: locale !== 'en', directionIds: [], whatYouDo: { summary: '', activities: [] },
    skills: [], workplaces: [], jobRoles: [], earnings: { status: 'unavailable', reason: 'reviewed_evidence_required' },
    studyPaths: { grades8To10: [], afterGrade10: [], afterGrade12: [{
      id: 'degree-route', kind: 'education_stage', description: 'A reviewed degree route', gradeIds: [], requirement: '', sourceIds: ['source-1'],
    }] }, sources: [{ id: 'source-1', label: 'Programme handbook', url: 'https://example.edu/programme' }], studyOptions: 'public_pilot',
  };
  vi.mocked(getCareerOverview).mockResolvedValue(overview);
  render(<QueryClientProvider client={new QueryClient()}><SavedCareerReader careerId={overview.id} locale={locale} intro={overview.overview} about={[{ id: 'work', title: 'Reviewed work', content: 'Design systems' }]} path={education} college={<div />} /></QueryClientProvider>);
  expect(screen.getByRole('tab', { name: copy.tabs.overview })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('Design systems')).toBeVisible();
  expect(screen.queryByText('A reviewed degree route')).toBeNull();
  fireEvent.keyDown(screen.getByRole('tab', { name: copy.tabs.study }), { key: 'Enter' });
  expect(await screen.findByText('A reviewed degree route')).toBeVisible();
  expect(screen.queryByText('Design systems')).toBeNull();
  expect(getCareerOverview).toHaveBeenCalledWith(overview.id, expect.any(AbortSignal), locale);
  expect(screen.getByRole('heading', { name: copy.stages[2] })).toBeVisible();
  expect(screen.getByText('Published entry example').closest('#how-to-get-there')).toBeTruthy();
  expect(screen.queryByText(copy.school)).toBeNull();
  expect(Boolean(screen.queryByText(copy.englishFallback))).toBe(locale !== 'en');
  expect(screen.getByRole('link', { name: 'Programme handbook' })).toHaveAttribute('href', 'https://example.edu/programme');
  expect(screen.getByRole('tabpanel', { name: copy.tabs.study })).toBeVisible();
});

it('opens a legacy college deep link in the study panel and keeps ungrouped guidance in Overview', () => {
  window.history.replaceState(null, '', '/dream-careers/designer?from=dashboard#courses-and-colleges');
  render(<SavedCareerSections locale="en" sections={[
    { id: 'about-career', title: 'Published duties', content: 'Role detail' },
    { id: 'courses-and-colleges', title: 'Reviewed colleges', content: 'Campus detail' },
    { id: 'future-topic', title: 'Other reviewed guidance', content: 'Reviewed detail' },
  ]} />);
  expect(screen.getByRole('tabpanel', { name: 'Study & colleges' })).toHaveTextContent('Campus detail');
  expect(screen.queryByText('Role detail')).toBeNull();
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Overview' }), { key: 'Enter' });
  expect(screen.getByRole('tabpanel', { name: 'Overview' })).toHaveTextContent('Reviewed detail');
  expect(screen.queryByText('Campus detail')).toBeNull();
  expect(window.location.hash).toBe('#career-overview');
});


it.each([false, true])('only exact facet identity/evidence suppresses the saved fallback (%s)', async exact => {
  const facet = { id: 'facet-grade-nine', gradeIds: ['grade9' as const], guidance: 'Same classroom prose.', sourceIds: ['source-school'] };
  const overview: CareerOverview = { schemaVersion: 1, id: 'adult-education-specialist', title: 'Adult Education', overview: 'Fixture', locale: 'en', translationFallback: false, directionIds: [], whatYouDo: { summary: '', activities: [] }, skills: [], workplaces: [], jobRoles: [], earnings: { status: 'unavailable', reason: 'reviewed_evidence_required' },
    studyPaths: { grades8To10: [{ id: exact ? 'guide:facet-grade-nine' : 'overview:independent', kind: 'subject', description: facet.guidance, gradeIds: ['grade9'], requirement: 'helpful', sourceIds: exact ? ['guide:source-school'] : ['independent-source'] }], afterGrade10: [], afterGrade12: [] }, sources: [], studyOptions: 'unavailable' };
  vi.mocked(getCareerOverview).mockResolvedValue(overview);
  render(<QueryClientProvider client={new QueryClient()}><SavedCareerReader careerId={overview.id} locale="en" grade="grade9" intro="Fixture" sourcedSubjectFacets={[facet]} path={[{ id: 'subjects', title: 'Exact subject fallback', content: 'Original bounded answer' }]} college={<div />} /></QueryClientProvider>);
  fireEvent.keyDown(screen.getByRole('tab', { name: savedCareerCopy.en.tabs.study }), { key: 'Enter' });
  expect(await screen.findByText(facet.guidance)).toBeVisible();
  if (exact) expect(screen.queryByText('Original bounded answer')).toBeNull();
  else expect(screen.getByText('Original bounded answer')).toBeVisible();
  expect(getCareerOverview).toHaveBeenCalledWith(overview.id, expect.any(AbortSignal), 'en', 'grade9');
});

it('recovers from an overview failure without losing the grade, requirement or source destination', async () => {
  const overview: CareerOverview = {
    schemaVersion: 1, id: 'data-scientist', title: 'Data Science', overview: 'Data', locale: 'en',
    translationFallback: false, directionIds: [], whatYouDo: { summary: '', activities: ['Review data'] },
    skills: [], workplaces: [], jobRoles: [], earnings: { status: 'unavailable', reason: 'reviewed_evidence_required' },
    studyPaths: {
      grades8To10: [
        { id: 'current', kind: 'subject', description: 'Compare two values', gradeIds: ['grade9', 'grade10'], requirement: 'helpful', geography: 'India', sourceIds: ['school'] },
        { id: 'other', kind: 'subject', description: 'Different activity', gradeIds: ['grade8'], requirement: 'required', sourceIds: [] },
      ],
      afterGrade10: [],
      afterGrade12: [{ id: 'later', kind: 'education_stage', description: 'Compare routes', gradeIds: [], requirement: 'one_possible_route', sourceIds: [] }],
    },
    sources: [{ id: 'school', label: 'School guide', url: 'https://example.edu/study' }], studyOptions: 'unavailable',
  };
  const get = vi.mocked(getCareerOverview).mockReset().mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue(overview);
  const client = new QueryClient();
  const reader = (grade: string) => <QueryClientProvider client={client}><SavedCareerReader careerId={overview.id} locale="en"
    grade={grade} intro="Data" path={education} college={<div />} /></QueryClientProvider>;
  const view = render(reader('grade9'));
  fireEvent.keyDown(screen.getByRole('tab', { name: savedCareerCopy.en.tabs.study }), {key: 'Enter'});
  expect(await screen.findByText(savedCareerCopy.en.error)).toBeVisible();
  expect(screen.getByText('Published entry example')).toBeVisible();
  const retry = screen.getByRole('button', {name: /try again|retry/i});
  expect(retry.compareDocumentPosition(screen.getByText('Published entry example')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(retry);
  expect(await screen.findByText('Compare two values')).toBeVisible();
  expect(get.mock.calls.map(args => args[3])).toEqual(['grade9', 'grade9']);
  for (const label of ['Grade 9, Grade 10', 'Helpful', 'India', 'One Possible Route']) expect(screen.getByText(label)).toBeVisible();
  expect(screen.queryByText('Different activity')).toBeNull();
  const source = screen.getByRole('link', {name: 'School guide'});
  expect(source).toHaveAttribute('target', '_blank');
  expect(source).toHaveAttribute('rel', 'noopener noreferrer');
  const opened: string[] = [];
  source.addEventListener('click', event => { event.preventDefault(); opened.push(source.getAttribute('href')!); });
  fireEvent.click(source);
  expect(opened).toEqual(['https://example.edu/study']);
  view.rerender(reader('grade8'));
  expect(screen.queryByText('Compare two values')).toBeNull();
  expect(await screen.findByText('Different activity')).toBeVisible();
  expect(screen.getByText('Required')).toBeVisible();
  expect(screen.queryByText('Helpful')).toBeNull();
  fireEvent.keyDown(screen.getByRole('tab', { name: savedCareerCopy.en.tabs.overview }), {key: 'Enter'});
  expect(await screen.findByText('Review data')).toBeVisible();
});
