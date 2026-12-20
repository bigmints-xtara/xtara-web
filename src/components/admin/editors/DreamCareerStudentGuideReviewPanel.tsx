'use client';

import { Button } from '@/components/ui/button';
import { useState, type ReactNode } from 'react';
import { NativeSelect } from '@/components/ui/native-select';
import { Badge } from '@/components/ui/badge';

import type { CuratedDreamCareer } from '@/types/curated-career';
import {
  resolveDreamCareerStudentGuideTranslation,
  type DreamCareerGuideLocale,
  type DreamCareerStudentGuideV1,
} from '@/types/dream-career-student-guide';

const LOCALES: Array<{ id: DreamCareerGuideLocale; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'ml', label: 'Malayalam' },
  { id: 'hi', label: 'Hindi' },
  { id: 'ta', label: 'Tamil' },
];

const views = ['Overview', 'Study & colleges', 'Sources'] as const;
type GuideView = typeof views[number];

export default function DreamCareerStudentGuideReviewPanel({ career, preview = false, contentLocale }: { career: CuratedDreamCareer; preview?: boolean; contentLocale?: DreamCareerGuideLocale }) {
  const [showEvidence, setShowEvidence] = useState(false);
  const [view, setView] = useState<GuideView>('Overview');
  const [selected, setLocale] = useState<DreamCareerGuideLocale>('en');
  const locale = contentLocale ?? selected;
  if (!career.studentGuide) return null;

  const guides: Partial<Record<DreamCareerGuideLocale, DreamCareerStudentGuideV1>> = {
    en: career.studentGuide,
  };
  for (const item of LOCALES) {
    if (item.id === 'en') continue;
    const translation = career.studentGuideTranslations?.[item.id];
    if (translation) guides[item.id] = resolveDreamCareerStudentGuideTranslation(career.studentGuide, translation);
  }
  const guide = guides[locale] ?? (contentLocale ? guides.en : undefined);
  const copy = career.translations?.[locale];
  const summary = copy?.summary || career.translations?.en?.summary;
  const completeness = career.contentCompleteness;
  const pendingSources = career.studentGuide.sources.filter(source => source.reviewStatus === 'pending').length;
  const rejected = career.studentGuide.sources.filter(source => source.reviewStatus === 'rejected').length;

  return (
    <section className="space-y-4 py-5 [overflow-wrap:anywhere]" data-testid="student-guide-admin-review">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Student Guide</h2>
        {!contentLocale && <NativeSelect aria-label="Student Guide language" className="w-auto" value={locale}
          onChange={event => setLocale(event.target.value as DreamCareerGuideLocale)}>
          {LOCALES.map(item => <option key={item.id} value={item.id} disabled={!guides[item.id]}>{item.label}</option>)}
        </NativeSelect>}
      </div>
      {preview && view === 'Overview' && summary && <p className="max-w-prose text-base leading-7">{summary}</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground/80">
        {completeness && <span>Guide {completeness.studentGuide} · Translations {completeness.translations}</span>}
        {pendingSources > 0 && <Badge variant="secondary">{pendingSources} source{pendingSources === 1 ? '' : 's'} pending review</Badge>}
        {rejected > 0 && <Badge variant="outline" className="border-destructive text-foreground">{rejected} rejected</Badge>}
        {!pendingSources && !rejected && <span>{career.studentGuide.sources.length ? 'Sources marked reviewed' : 'No sources recorded'}</span>}
      </div>
      {locale !== 'en' && <p className="text-sm text-muted-foreground">Missing translations appear in English.</p>}
      {completeness?.pendingFields.length ? (
        <details className="rounded-lg border bg-background p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Known content gaps ({completeness.pendingFields.length})</summary>
          <ul className="mt-3 grid gap-2 text-muted-foreground sm:grid-cols-2">
            {completeness.pendingFields.map((field) => <li className="font-mono text-xs" key={field}>{field}</li>)}
          </ul>
        </details>
      ) : null}
      {preview && <div role="group" aria-label="Guide sections" className="flex flex-wrap gap-x-4 border-b">
        {views.map(item => <Button key={item} type="button" variant="surface" aria-pressed={view === item}
          className="min-h-11 border-b-2 border-transparent text-sm font-medium text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary"
          onClick={() => setView(item)}>{item}</Button>)}
      </div>}
      {preview && view !== 'Sources' && <Button type="button" variant="link" className="h-auto p-0" aria-pressed={showEvidence}
        onClick={() => setShowEvidence(!showEvidence)}>{showEvidence ? 'Hide field sources' : 'Show field sources'}</Button>}
      {guide ? <StudentGuideDocument guide={guide} view={preview ? view : undefined} showEvidence={showEvidence} /> :
        <p className="text-sm text-muted-foreground">This translation is unavailable.</p>}
    </section>
  );
}

export function StudentGuideDocument({ guide, view, showEvidence }: { guide: DreamCareerStudentGuideV1; view?: GuideView; showEvidence?: boolean }) {
  const about = guide.aboutCareer;
  const path = guide.howToGetThere;
  const now = guide.whatYouCanDoNow;

  const overview = !view || view === 'Overview';
  const study = !view || view === 'Study & colleges';
  const metadata = (ids: string[], context?: string) =>
    [context, (!view || showEvidence) && evidence(ids)].filter(Boolean).join(' · ');
  const topics = guide.additionalTopics.filter(topic => !view || (study ? topic.chapter === 'howToGetThere' : topic.chapter !== 'howToGetThere'));

  return (
    <div className="space-y-6" data-guide-locale={guide.locale}>
      {overview && <ReviewChapter title="About the career">
        <ReviewText label="What you do" value={about.whatYouDo} />
        <ReviewCollection label="Activities" items={about.activities.map((activity) => (
          <ReviewItem key={activity.id} title={activity.title} meta={metadata(activity.sourceIds)}>{activity.description}</ReviewItem>
        ))} />
        <ReviewCollection label="A day in the life" items={[...about.dayInLife].sort((left, right) => left.order - right.order).map((moment) => (
          <ReviewItem key={moment.id} title={`${moment.timeLabel} · ${moment.title}`} meta={metadata(moment.sourceIds)}>{moment.description}</ReviewItem>
        ))} />
        <ReviewText label="Why it matters" value={about.whyItMatters} />
        <ReviewCollection label="Earnings" items={about.earnings.map((earning) => (
          <ReviewItem
            key={earning.id}
            title={`${formatMoney(earning.amountMin)}–${formatMoney(earning.amountMax)} per ${earning.period}`}
            meta={metadata(earning.sourceIds, `${earning.careerStage} · ${earning.geography} · as of ${earning.asOf}`)}
          />
        ))} />
        <ReviewCollection label="Notable people" items={about.notablePeople.map((person) => (
          <ReviewItem key={person.id} title={person.name} meta={metadata(person.sourceIds)}>{person.whyRelevant}</ReviewItem>
        ))} />
        <IdentifierList label="Related career IDs" values={about.relatedCareerIds} />
      </ReviewChapter>}
      {overview && <ReviewChapter title="Skills and progression">
        <IdentifierList label="Learning resource IDs" values={now.learningResourceIds} />
        <ReviewCollection label="Skills" items={now.skills.map((skill) => (
          <ReviewItem key={skill.skillId} title={skill.skillId} meta={metadata(skill.sourceIds, skill.importance)}>{skill.howUsed}</ReviewItem>
        ))} />
        <ReviewCollection label="Tools" items={now.tools.map((tool) => (
          <ReviewItem key={tool.toolId} title={tool.toolId} meta={metadata(tool.sourceIds, tool.importance)}>{tool.whyLearn}</ReviewItem>
        ))} />
        <ReviewCollection label="First-job bridge" items={[...path.firstJobBridge].sort((left, right) => left.order - right.order).map((step) => (
          <ReviewItem key={step.id} title={`${step.order}. ${step.title}`} meta={metadata(step.sourceIds)}>{step.description}</ReviewItem>
        ))} />
        <ReviewCollection label="Career progression" items={[...path.careerProgression].sort((left, right) => left.order - right.order).map((stage) => (
          <ReviewItem key={stage.id} title={`${stage.order}. ${stage.title}`} meta={metadata(stage.sourceIds, stage.level)}>{stage.description}</ReviewItem>
        ))} />
        <IdentifierList label="Employer link IDs" values={path.employerLinkIds} />
        <IdentifierList label="Opportunity query" values={[path.opportunityQuery.careerId]} />
        {now.starterActivity ? (
          <ReviewCollection label="Starter activity" items={[
            <ReviewItem key={now.starterActivity.id} title={now.starterActivity.title} meta={metadata(now.starterActivity.sourceIds, `${now.starterActivity.estimatedMinutes} minutes`)}>{now.starterActivity.description}</ReviewItem>,
          ]} />
        ) : <ReviewCollection label="Starter activity" items={[]} />}
      </ReviewChapter>}
      {study && <ReviewChapter title="Study pathways">
        {view && <p className="text-sm text-muted-foreground">This revision covers study routes. College listings come from the live catalogue.</p>}
        <ReviewCollection label="Subjects" items={path.subjects.flatMap((subject, index) => {
          const facets = subject.gradeFacets?.length ? subject.gradeFacets : [subject];
          return facets.map((facet, position) => {
            const grades = facet.gradeIds.map(grade => view ? grade.replace('grade', 'Grade ') : grade).join(', ');
            const field = (!view || showEvidence) && 'id' in facet ? ` · studentGuide.howToGetThere.subjects.${index}.gradeFacets.${position}.guidance` : '';
            return <ReviewItem key={subject.subjectId + '-' + position} title={subject.subjectId}
              meta={metadata(facet.sourceIds, `${subject.importance} · ${grades}`) + field}>{facet.guidance}</ReviewItem>;
          });
        })} />
        <ReviewCollection label="Education routes" items={path.educationRoutes.map((route) => (
          <ReviewItem key={route.id} title={route.title} meta={metadata(route.sourceIds, route.routeType)}>
            {route.description}
            <IdentifierLine label="Course concepts" values={route.courseConceptIds} />
          </ReviewItem>
        ))} />
        <ReviewCollection label="Entrance exams" items={now.entranceExams.map((exam) => (
          <ReviewItem key={exam.id} title={exam.name} meta={metadata(exam.sourceIds, exam.requirement)}>
            <a className="break-all text-primary underline-offset-4 hover:underline" href={exam.officialUrl} rel="noreferrer" target="_blank">{exam.officialUrl}</a>
            <IdentifierLine label="Applies to routes" values={exam.appliesToRouteIds} />
          </ReviewItem>
        ))} />
      </ReviewChapter>}
      {(overview || study) && topics.length > 0 && <ReviewChapter title="Additional topics">
        <ReviewCollection label="Topics" items={topics.map((topic) => (
          <ReviewItem key={topic.id} title={topic.title} meta={metadata(topic.sourceIds, topic.chapter)}>
            {topic.summary ? <p>{topic.summary}</p> : null}
            {topic.blocks.map((block, index) => (
              <div className="mt-2" key={`${topic.id}-${block.type}-${index}`}>
                {block.type === 'paragraph' ? <p>{block.text}</p> : null}
                {block.type === 'bullets' ? <ul className="list-disc space-y-1 pl-5">{block.items.map((item) => <li key={item}>{item}</li>)}</ul> : null}
                {block.type === 'resourceLinks' ? <IdentifierLine label="Resource IDs" values={block.resourceIds} /> : null}
              </div>
            ))}
          </ReviewItem>
        ))} />
      </ReviewChapter>}
      {(!view || view === 'Sources') && <ReviewChapter title="Evidence and provenance">
        <ReviewCollection label="Embedded sources" items={guide.sources.map((source) => (
          <ReviewItem key={source.id} title={source.label} meta={`${source.organization} · ${source.reviewStatus}${source.lastVerifiedAt ? ` · verified ${source.lastVerifiedAt}` : ''}`}>
            <a className="break-all text-primary underline-offset-4 hover:underline" href={source.url} rel="noreferrer" target="_blank">{source.url}</a>
          </ReviewItem>
        ))} />
        <ReviewText label="Source version" value={guide.provenance.sourceVersion} />
        <IdentifierList label="Provenance source IDs" values={guide.provenance.sourceIds} />
        <ReviewText label="Authored by" value={guide.provenance.authoredBy || ''} />
        <ReviewText label="Authored at" value={guide.provenance.authoredAt || ''} />
      </ReviewChapter>}
    </div>
  );
}

function ReviewChapter({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-5">
    <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
    {children}
  </section>;
}

function ReviewText({ label, value }: { label: string; value: string }) {
  return <div><h4 className="text-sm font-semibold">{label}</h4>
    <p className="mt-1 whitespace-pre-wrap leading-7 text-muted-foreground">{value.trim() || 'Not provided yet'}</p>
  </div>;
}

function ReviewCollection({ label, items }: { label: string; items: ReactNode[] }) {
  return <div>
    <h4 className="text-sm font-semibold">{label}</h4>
    {items.length ? <div className="mt-2 space-y-4">{items}</div> :
      <p className="mt-1 text-sm text-muted-foreground">Not provided yet</p>}
  </div>;
}

function ReviewItem({ title, meta, children }: { title: string; meta?: string; children?: ReactNode }) {
  return <div className="border-l-2 border-primary/20 pl-3">
    <p className="text-sm font-medium">{title}</p>
    {children && <div className="mt-1 text-sm leading-6 text-muted-foreground">{children}</div>}
    {meta && <p className="mt-1 text-xs leading-5 text-muted-foreground/80">{meta}</p>}
  </div>;
}

function IdentifierList({ label, values }: { label: string; values: string[] }) {
  return <details className="text-sm text-muted-foreground">
    <summary className="cursor-pointer">{label} ({values.length})</summary>
    <p className="mt-2">{values.join(', ') || 'Not provided yet'}</p>
  </details>;
}

function IdentifierLine({ label, values }: { label: string; values: string[] }) {
  return values.length ? <IdentifierList label={label} values={values} /> : null;
}

function evidence(sourceIds: string[]): string {
  return sourceIds.length ? `sources: ${sourceIds.join(', ')}` : 'no source IDs';
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);
}
