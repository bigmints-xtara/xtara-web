'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import PlayStoreButton from '@/components/PlayStoreButton';
import { useTranslations } from '@/i18n/language-provider';

export default function HomeAppLinks() {
  const { messages } = useTranslations();
  const { downloadSection } = messages.download;
  return <section id="download-app" className="mb-8 flex flex-col gap-5 border-t border-border py-8 sm:mb-12 md:flex-row md:items-center md:justify-between md:gap-8" aria-labelledby="download-app-title">
    <h2 id="download-app-title" className="text-xl font-semibold leading-7">{messages.download.hero.title}</h2>
    <div className="flex shrink-0 flex-wrap gap-3">
      <Button asChild variant="outline" className="min-h-14 w-full sm:w-auto">
        <Link href="/explore">{downloadSection.browserLabel}</Link>
      </Button>
      <PlayStoreButton dark url={downloadSection.playStoreUrl} />
    </div>
  </section>;
}
