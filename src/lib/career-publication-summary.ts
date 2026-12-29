import type { ReviewSnapshot } from './career-review-evidence';

const languages = { en: 'English', ml: 'Malayalam', hi: 'Hindi', ta: 'Tamil' } as const;

// A publication check can return hundreds of path-level diagnostics. Keep those
// in the API snapshot and present each task once, even with older API responses.
export function publicationSummary({ coverage, content }: Pick<ReviewSnapshot, 'coverage' | 'content'>): string[] {
  if (coverage.complete) return [];
  const messages = coverage.blockers;
  const tasks: string[] = [];
  const missing = Object.entries(languages)
    .filter(([code]) => messages.some(line => line.startsWith(code + ' profile ') || line.startsWith(code + ' has ')))
    .map(([, name]) => name);
  if (missing.length) tasks.push('Complete the ' + new Intl.ListFormat('en').format(missing) + ' text.');
  if (messages.some(line => /guide sources|\.sources\[/i.test(line))) {
    const sources = (content.studentGuide as { sources?: { reviewStatus?: string }[] } | undefined)?.sources ?? [];
    const pending = sources.filter(source => source.reviewStatus !== 'reviewed').length;
    tasks.push(pending ? `Review ${pending} guide source${pending === 1 ? '' : 's'}.` : 'Check the guide sources and verification dates.');
  }
  if (messages.some(line => /^Guide:/.test(line) && !line.includes('.sources['))) tasks.push('Check the student guide for missing or invalid content.');
  if (messages.some(line => /human (evidence|factual|translation)|missing .* review/i.test(line))) tasks.push('Finish recording the required reviews.');
  return tasks.length ? tasks : ['Check the saved version and complete the outstanding reviews.'];
}
