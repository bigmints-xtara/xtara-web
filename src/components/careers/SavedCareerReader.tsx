'use client';

import { LoaderCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import type { ReactNode } from 'react';
import type { CareerOverview } from '@/types/career-overview';
import type { Locale } from '@/i18n/config';
import { getCareerOverview } from '@/lib/career-overview-api';
import { XtaraApiError } from '@/lib/api/client';
import { enumLabel, formatGrade } from './guide-labels';
import { renderSavedSource } from './SavedCareerContractView';
import SavedCareerSections from './SavedCareerSections';
import { savedCareerCopy } from './saved-career-copy';
import { studyOptionsCopy } from './study-options-copy';

export type SavedGuideQuestion = {
  id: string;
  title: string;
  content: ReactNode;
  withoutProjectedRoles?: (roles: CareerOverview['jobRoles']) => ReactNode;
};
type Section = { id: string; title: string; content: ReactNode };

function facts(values: string[]) {
  return <ul className="list-disc space-y-2 ps-5 marker:text-primary">{values.map(value => <li key={value}>{value}</li>)}</ul>;
}

function Questions({ items }: { items: SavedGuideQuestion[] }) {
  return items.map(item => <section key={item.id} id={`guide-question-${item.id}`} className="scroll-mt-24">
    <h3 className="mb-2 text-base font-semibold text-foreground">{item.title}</h3>{item.content}
  </section>);
}

export default function SavedCareerReader({ careerId, locale, intro, about = [], path = [], now = [], college, guideSources, fallbackText, guideInEnglish = false, grade, recovery, sourcedSubjectFacets = [] }: {
  careerId: string; locale: Locale; intro: string; about?: SavedGuideQuestion[]; path?: SavedGuideQuestion[]; now?: SavedGuideQuestion[];
  recovery?: { busy: boolean; retry: () => void };
  college: ReactNode; guideSources?: ReactNode; fallbackText?: string; guideInEnglish?: boolean; grade?: string; sourcedSubjectFacets?: import('@/types/dream-career-student-guide').CareerSubjectGradeFacet[];
}) {
  const copy = savedCareerCopy[locale];
  const { data: overview, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['career-overview', careerId, locale, grade ?? ''],
    queryFn: ({ signal }) => grade
      ? getCareerOverview(careerId, signal, locale, grade as import('@/types/dream-career-student-guide').StudentGuideGrade)
      : getCareerOverview(careerId, signal, locale),
    staleTime: 300_000, retry: false, meta: { authScope: 'public' },
  });
  const missing = error instanceof XtaraApiError && error.status === 404;
  const failed = Boolean(error) && !missing;
  function retryStudy() {
    // If Study was the only tab, the successful read may add Overview before it.
    if (!window.location.hash) window.history.replaceState(window.history.state, '', '#career-study');
    void refetch();
  }
  const sources = (ids: string[]) => {
    return ids.map((id, index) => {
      const source = overview?.sources.find(item => item.id === id);
      if (!source || !/^https:\/\//i.test(source.url)) return null;
      return renderSavedSource(source.label, source.url, index);
    });
  };
  const work: SavedGuideQuestion[] = about.filter(item => item.id !== 'earnings');
  const professionalTopics = new Set(['first-job-bridge', 'career-progression', 'employers', 'opportunities']);
  const isProfessional = (item: SavedGuideQuestion) => professionalTopics.has(item.id)
    || (careerId === 'ai-governance-specialist' && item.id.endsWith('legacy-entry-routes'));
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(value => b.includes(value));
  const coveredFacets = !recovery && sourcedSubjectFacets.length > 0 && sourcedSubjectFacets.every(facet => Object.values(overview?.studyPaths ?? {}).some(rows => rows.some(row =>
    (!grade || !row.gradeIds.length || row.gradeIds.includes(grade)) && row.id === `guide:${facet.id}` && row.description === facet.guidance && sameSet(row.gradeIds, facet.gradeIds)
    && sameSet(row.sourceIds, facet.sourceIds.map(id => `guide:${id}`)))));
  const preparation = path.filter(item => !isProfessional(item) && !(item.id === 'subjects' && coveredFacets));
  const progression = path.filter(isProfessional).flatMap(item => {
    if (!item.withoutProjectedRoles || !overview?.jobRoles.length) return [item];
    const content = item.withoutProjectedRoles(overview.jobRoles);
    return content == null ? [] : [{ ...item, content }];
  });
  const practice = now;
  const activities = overview?.whatYouDo.activities.filter(value => value !== intro) ?? [];
  const sections: Section[] = [];
  if (activities.length || overview?.workplaces.length || work.length) {
    const fallbackWork = work.filter(item =>
      !(activities.length && (item.id === 'what-you-do' || item.id.endsWith('legacy-daily-work'))) &&
      !(overview?.workplaces.length && item.id.endsWith('legacy-work-setting')));
    sections.push({ id: 'about-career', title: copy.work, content: <>
      {activities.length > 0 && facts(activities)}
      {Boolean(overview?.workplaces.length) && <p>{overview?.workplaces.join(' · ')}</p>}
      <Questions items={fallbackWork} />
    </> });
  }
  const phases = (['grades8To10', 'afterGrade10', 'afterGrade12'] as const).flatMap((key, index) => {
    const items = (recovery ? [] : overview?.studyPaths[key] ?? []).filter(item =>
      !grade || !item.gradeIds?.length || item.gradeIds.includes(grade));
    return items.length ? [{ key, label: copy.stages[index], items }] : [];
  });
  const studentPhase = grade === 'grade12' ? 'afterGrade12' : grade === 'grade11' || grade === 'grade10' ? 'afterGrade10' : 'grades8To10';
  sections.push({ id: 'how-to-get-there', title: copy.study, content: <>
    {recovery && <div role="status"><p>{copy.guideOnly}</p>
      <Button type="button" variant="surface" aria-label={copy.retryStudy}
        className="mt-3 flex min-h-[50px] w-full items-center justify-center whitespace-normal rounded-[12px] bg-[var(--xtara-sky)] px-5 py-3.5 text-sm font-medium text-[var(--xtara-navy)] hover:brightness-95 aria-busy:opacity-50"
        aria-disabled={recovery.busy} aria-busy={recovery.busy} onClick={recovery.retry}>
        {recovery.busy ? <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" /> : copy.retryStudy}
      </Button></div>}
    {!recovery && failed && <div role="status"><p>{copy.error}</p><Button variant="link" className="min-h-11" disabled={isFetching} onClick={retryStudy}>{studyOptionsCopy[locale].retry}</Button></div>}
    {phases.length > 1 && <div className="flex flex-wrap gap-x-4">{phases.map(phase =>
      <a key={phase.key} className={`inline-flex min-h-11 items-center text-sm text-primary underline ${phase.key === studentPhase ? 'font-bold' : ''}`} href={`#study-${phase.key}`}>{phase.label}</a>)}</div>}
    {phases.map(phase => <section id={`study-${phase.key}`} key={phase.key} className="scroll-mt-24">
      <h3 className="font-semibold text-foreground">{phase.label}</h3>
      <ul className="mt-2 space-y-3">{phase.items.map(item => <li key={item.id} className="border-s-2 border-border ps-3">
        {(item.title || item.pathwayTitle) && <strong className="text-foreground">{item.title || item.pathwayTitle}</strong>}
        <p>{item.description}</p>
          {Boolean(item.gradeIds?.length) && <p className="text-sm">{item.gradeIds.map(id => formatGrade(id, locale)).join(', ')}</p>}
          {item.requirement && <p className="text-sm">{enumLabel(item.requirement === 'one_possible_route' ? 'onePossibleRoute' : item.requirement, locale)}</p>}
          {item.geography && <p className="text-sm">{item.geography}</p>}{sources(item.sourceIds)}
      </li>)}</ul>
    </section>)}
    {preparation.length > 0 && <Questions items={preparation} />}
    {!recovery && !phases.length && !preparation.length && (!isPending && !failed) && <p>{copy.school}</p>}
    {!recovery && !preparation.length && isPending && <p role="status">{copy.loading}</p>}
  </> });
  sections.push({ id: 'courses-and-colleges', title: copy.colleges, content: college });
  if (practice.length || overview?.skills.length) sections.push({ id: 'what-you-can-do-now', title: copy.skills, content: <>
    {overview && overview.skills.length > 0 && facts(overview.skills)}
    <Questions items={practice.filter(item => !(overview?.skills.length && (item.id === 'skills' || item.id.endsWith('legacy-skills-to-build'))))} />
  </> });
  if (progression.length || overview?.jobRoles.length) sections.push({ id: 'career-progression', title: copy.progression, content: <>
    {overview?.jobRoles.map(role => <section key={role.id}><h3 className="font-semibold text-foreground">{role.label}</h3><p>{role.description}</p>
      {role.jobTitles.length > 0 && <p>{role.jobTitles.join(' · ')}</p>}{sources(role.sourceIds)}</section>)}
    <Questions items={progression} />
  </> });
  const pay = overview?.earnings;
  if (pay?.status === 'available') sections.push({ id: 'pay-outlook', title: copy.pay, content: <><p>{pay.description}</p><p className="text-sm">{[pay.geography, pay.experience, pay.measure, pay.population, pay.asOf].filter(Boolean).join(' · ')}</p>{sources(pay.sourceIds)}</> });
  return <SavedCareerSections sections={sections} locale={locale} englishFallback={guideInEnglish || overview?.translationFallback} fallbackText={fallbackText}>{guideSources}</SavedCareerSections>;
}
