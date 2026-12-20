import { createContext, useContext, useState } from 'react';
import type { CuratedDreamCareer, FutureDirection } from '@/types/curated-career';

export const languages = { en: 'English', ml: 'Malayalam', hi: 'Hindi', ta: 'Tamil' };
export type Locale = keyof typeof languages;
export const locales = Object.keys(languages) as Locale[];
export type GuidanceRecord = (FutureDirection | CuratedDreamCareer) & {
  deletedAt?: unknown;
  versionControl?: { revision?: number };
};

export const GuidanceLanguage = createContext<[Locale, (locale: Locale) => void] | null>(null);

export function useGuidanceLanguage() {
  const local = useState<Locale>('en');
  return useContext(GuidanceLanguage) ?? local;
}

// A mapped summary is not a claim that every guide field has been translated.
export function summaryState(record: GuidanceRecord, locale: Locale) {
  const copy = record.translations?.[locale];
  const title = copy?.title?.trim();
  const summary = copy?.summary?.trim();
  return title && summary ? 'Mapped' : title || summary ? 'Partial' : 'Missing';
}
