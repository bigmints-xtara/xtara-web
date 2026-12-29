import { TRANSLATABLE_STUDENT_GUIDE_PATHS } from '@/types/dream-career-student-guide';
import type { ReviewKind, ReviewSnapshot } from './career-review-evidence';

const locales: Record<string, string> = { en: 'English', hi: 'Hindi', ta: 'Tamil', ml: 'Malayalam' };
export const scopeLabel = (key: string) => locales[key] ?? key.replace(/^grade(\d+)$/, 'Grade $1');
const words = (key: string) => /^\d+$/.test(key) ? String(Number(key) + 1)
  : key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, letter => letter.toUpperCase());

export function fieldLabel(path: string) {
  const [root, ...keys] = path.split('.');
  const language = root === 'studentGuide' ? 'en' : keys.shift() ?? '';
  return [scopeLabel(language), ...keys.map(words)].join(' · ');
}

// Only offer saved values. In particular, never substitute the English field
// for a missing translation. The server validates every selected field again.
export function reviewFields(content: ReviewSnapshot['content'], kind: ReviewKind) {
  const fields: { path: string; label: string; text: string }[] = [];
  const chapter = /^(aboutCareer|howToGetThere|whatYouCanDoNow|additionalTopics)$/;
  function visit(value: unknown, path: string, relative: string, profile: boolean) {
    if (value == null) return;
    if (typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (/^(?:id|.*Ids?)$/.test(key) || (!profile && !relative && !chapter.test(key))) continue;
        visit(child, path + '.' + key, relative + '.' + key, profile);
      }
      return;
    }
    if (!String(value).trim()) return;
    if (kind !== 'factual') {
      if (typeof value !== 'string') return;
      if (!profile && !TRANSLATABLE_STUDENT_GUIDE_PATHS.has('$' + relative.replace(/\.\d+(?=\.|$)/g, '[*]'))) return;
      if (kind === 'grade' && !/^\.howToGetThere\.subjects\.\d+\.guidance$/.test(relative)) return;
      if (kind === 'jurisdiction' && !/^\.howToGetThere\.(educationRoutes|subjects)\./.test(relative)) return;
    }
    fields.push({ path, label: fieldLabel(path), text: String(value) });
  }
  const profiles = content.translations as Record<string, unknown> | undefined;
  const guides = content.studentGuideTranslations as Record<string, unknown> | undefined;
  for (const language of kind === 'factual' ? ['en'] : Object.keys(locales)) {
    visit(profiles?.[language], 'translations.' + language, '', true);
    visit(language === 'en' ? content.studentGuide : guides?.[language],
      language === 'en' ? 'studentGuide' : 'studentGuideTranslations.' + language, '', false);
  }
  return fields;
}
