import Link from 'next/link';
import { ArrowRight, ChevronRight, ExternalLink, GraduationCap, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ExplorerScene } from './explorer/ExplorerScene';
import { Button } from '@/components/ui/button';
import type { SavedCareerBlock, SavedCareerScreen } from '@/lib/saved-career-screen';
import { savedCareerHref, studyOptionsHref } from '@/lib/study-options';
import SavedOfferingLink from './SavedOfferingLink';
import styles from './SpecializationChoices.module.css';
import SavedCareerSections from './SavedCareerSections';
import typography from './CareerGuideTypography.module.css';
import sourceStyles from './SavedCareerSourceLink.module.css';

// Keep published web anchors stable across contract versions and native clients.
const anchors: Record<string, string> = { work: 'about-career', study: 'how-to-get-there', colleges: 'courses-and-colleges', skills: 'what-you-can-do-now', progression: 'career-progression', pay: 'pay-outlook', sources: 'sources' } as const;

export default function SavedCareerContractView({ screen, retry }: { screen: SavedCareerScreen; retry: () => void }) {
  const studyHref = studyOptionsHref(screen.careerId, savedCareerHref(screen.careerId));
  const render = (block: SavedCareerBlock, key: number) => {
    switch (block.kind) {
      case 'text': return <p key={key}>{block.text}</p>;
      case 'heading': return <h3 key={key} id={block.phase && `study-${block.phase}`} aria-current={block.current ? 'step' : undefined}
        className="flex items-start gap-2 font-semibold text-foreground">
        {block.current && <GraduationCap aria-hidden="true" size={20} className={typography.currentPhaseIcon} />}
        <span className="min-w-0">{block.text}</span>
      </h3>;
      case 'list': return <ul key={key} className="list-disc space-y-2 ps-5">{block.items.map((item, i) => <li key={i}>{item}</li>)}</ul>;
      case 'link': return renderSavedSource(block.label, block.url, key);
      case 'specializations': return <ul key={key} className={styles.choices}>
        {block.items.map(item => <li key={item.id} className="min-w-0">
          <Card className="h-full gap-0 rounded-none border-0 border-b bg-transparent py-0">
            <Link data-specialization-id={item.id} href={'/explore?' + new URLSearchParams({ career: item.id, step: 'work' })}
              className={styles.choice}>
              {item.illustration && <div className={styles.art}>
                <ExplorerScene illustration={item.illustration} decorative placeholder="" sizes="(max-width: 600px) 96px, 160px" />
              </div>}
              <h3 className={styles.title}>{item.title}</h3>
              <ArrowRight size={19} aria-hidden="true" className={styles.arrow} />
              {item.overview && <p className={styles.description}>{item.overview}</p>}
            </Link>
          </Card>
        </li>)}
      </ul>;
      case 'offering': return <div key={block.offering.offeringId} className="rounded-xl border border-border bg-card px-4"><SavedOfferingLink careerId={screen.careerId} offering={block.offering} label={block.matchLabel} /></div>;
      case 'action':
        if (block.action === 'retry') return <Button key={key} variant="surface" className={sourceStyles.link} onClick={retry}>
          <span className={sourceStyles.icon} aria-hidden="true"><RefreshCw size={21} /></span>
          <span className={sourceStyles.label}>{block.label}</span>
          <ChevronRight size={20} className={sourceStyles.chevron} aria-hidden="true" />
        </Button>;
        return <Button key={key} asChild><Link href={block.action === 'all_states' ? studyHref + '&state=all' : studyHref}>{block.label}</Link></Button>;
    }
  };
  return <SavedCareerSections tabs={screen.tabs} locale={screen.locale} englishFallback={screen.englishFallback} sections={screen.sections.map(section => ({
    id: anchors[section.id] ?? `guide-section-${section.id}`, semanticId: section.id, title: section.title, content: section.blocks.map(render),
  }))} />;
}

export function renderSavedSource(label: string, url: string, key: number) {
  return <Button key={key} variant="surface" asChild className={sourceStyles.link}>
        <a href={url} target="_blank" rel="noopener noreferrer">
          <span className={sourceStyles.icon} aria-hidden="true"><ExternalLink size={21} /></span>
          <span className={sourceStyles.label}>{label}</span>
          <ChevronRight size={20} className={sourceStyles.chevron} aria-hidden="true" />
        </a>
      </Button>;
}
