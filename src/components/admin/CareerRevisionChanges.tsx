import type { CareerContentVersion } from '@/lib/career-content-versions';
import { isEnglishCatalogueGuideCandidate } from '@/lib/career-content-versions';

const labels = new Map(Object.entries({
  en: 'English', ml: 'Malayalam', hi: 'Hindi', ta: 'Tamil',
  translations: 'Translations', gradeGuidance: 'Grade activities',
  studentGuide: 'Student Guide', studentGuideTranslations: 'Guide translations',
  aboutCareer: 'Overview', howToGetThere: 'Study and work', whatYouCanDoNow: 'Next steps',
  sourceIds: 'Source IDs', roleIds: 'Dream Careers', skillIds: 'Skills', toolIds: 'Tools',
  futureDirectionIds: 'Future Directions', primaryFutureDirectionId: 'Primary direction',
}));

// Revision bookkeeping changes even when every authored field stays the same.
const bookkeeping = new Set([
  'id', 'version', 'versionControl', '_revision', 'publishedAt', 'published',
  'draft', 'status', 'inReview', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
]);

function title(key: string) {
  if (/^\d+$/.test(key)) return 'Item ' + (Number(key) + 1);
  const words = key.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();
  return labels.get(key) ?? words.charAt(0).toUpperCase() + words.slice(1);
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

type Change = { path: string[]; before: unknown; after: unknown };

// Keep the saved order. A move changes the content at both positions.
function changes(before: unknown, after: unknown, path: string[], output: Change[]) {
  if (before === after) return;
  if ((record(before) || before === undefined) && (record(after) || after === undefined)) {
    const left = before ?? {};
    const right = after ?? {};
    const keys = new Set([...Object.keys(right), ...Object.keys(left)]);
    if (keys.size) {
      for (const key of keys) {
        if (!path.length && bookkeeping.has(key)) continue;
        if (path.length === 1 && path[0] === 'review' && ['reviewedAt', 'reviewedBy'].includes(key)) continue;
        changes(Object.hasOwn(left, key) ? left[key] : undefined, Object.hasOwn(right, key) ? right[key] : undefined, [...path, key], output);
      }
      return;
    }
  }
  if ((Array.isArray(before) || before === undefined) && (Array.isArray(after) || after === undefined)) {
    const length = Math.max(before?.length ?? 0, after?.length ?? 0);
    if (length) {
      for (let index = 0; index < length; index++) {
        changes(before?.[index], after?.[index], [...path, String(index)], output);
      }
      return;
    }
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) output.push({ path, before, after });
}

function display(value: unknown) {
  if (value === undefined) return 'Not present';
  if (value === null) return 'Not set';
  if (value === '') return 'Blank';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export default function CareerRevisionChanges({ published, proposed }: {
  published: CareerContentVersion | null;
  proposed: CareerContentVersion;
}) {
  if (!published || published.status !== 'live' || published.recordId !== proposed.recordId ||
      published.collectionName !== proposed.collectionName) {
    return <p className="p-6 text-sm" role="status">No published revision is available for comparison. Open Preview to read the proposal.</p>;
  }
  const rows: Change[] = [];
  changes(published.content, proposed.content, [], rows);
  const groups = new Map<string, Change[]>();
  for (const row of rows) {
    const group = row.path.length === 1 ? 'Record' : title(row.path[0]);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(row);
  }
  return <article className="mx-auto max-w-4xl space-y-6 px-4 py-6 [overflow-wrap:anywhere] sm:px-8">
    <header>
      <h2 className="text-lg font-semibold tracking-tight">Changes since revision {published.revision}</h2>
      <p className="mt-1 text-sm text-muted-foreground/80">
        {rows.length ? `${rows.length} changed ${rows.length === 1 ? 'field' : 'fields'}` : 'No content changes in this revision.'}
      </p>
      {isEnglishCatalogueGuideCandidate(proposed) && <p className="mt-2 text-sm font-medium">Only the English guide will be published. Existing translations stay in place.</p>}
    </header>
    {Array.from(groups, ([group, entries]) => (
      <details key={group} open={rows.length <= 8 || groups.size === 1} className="border-t">
        <summary className="cursor-pointer py-4 font-semibold">{group} <span className="ml-1 text-sm font-normal text-muted-foreground/80">({entries.length})</span></summary>
        <div className="divide-y">
          {entries.map(({ path, before, after }) => (
            <section key={JSON.stringify(path)} className="space-y-2 py-4 first:pt-0">
              <h3 className="text-sm font-semibold">{path.slice(path.length > 1 ? 1 : 0).map(title).join(' · ')}</h3>
              <dl className="grid gap-3 md:grid-cols-2">
                <div className="min-w-0 rounded-lg border p-3">
                  <dt className="text-xs font-medium text-muted-foreground/80">Published</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-sm leading-6">{display(before)}</dd>
                </div>
                <div className="min-w-0 rounded-lg bg-primary/[0.06] p-3">
                  <dt className="text-xs font-medium text-primary">{after === undefined ? 'Removed' : before === undefined ? 'Added' : 'Proposed'}</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-sm leading-6">{display(after)}</dd>
                </div>
              </dl>
            </section>
          ))}
        </div>
      </details>
    ))}
  </article>;
}
