import { z } from 'zod';
import { xtaraApi } from '@/lib/api/client';

const text = z.string().min(1);
const source = z.object({
  url: z.url({ protocol: /^https$/ }).refine(value => {
    const url = new URL(value);
    return !url.username && !url.password;
  }),
  label: text, locator: text, checkedOn: text,
});
const common = {
  id: text, description: text, editorialPath: text, editorialReview: text,
  sources: z.array(source).min(1),
};
const fact = z.discriminatedUnion('kind', [
  z.strictObject({ ...common, kind: z.literal('jobRole'), title: text, stage: text }),
  z.strictObject({ ...common, kind: z.literal('study'), title: text, geography: text,
    phase: z.enum(['grades8To10', 'afterGrade10', 'afterGrade12']), gradeIds: z.array(text), requirement: text }),
  z.strictObject({ ...common, kind: z.literal('qualitativePay'), geography: text,
    experience: text, population: text, asOf: text, measure: text }),
]);
const release = z.object({
  id: z.uuid(), career_id: text, canonical_revision: z.number().int(), previous_id: z.uuid().nullable(),
  lock_version: z.number().int().positive(), checksum: z.string().regex(/^[a-f0-9]{64}$/),
  state: z.enum(['draft', 'approved', 'live']), review_note: z.string().nullable(),
  facts: z.object({ careerId: text, schemaVersion: z.literal(1), catalogueCommit: text,
    englishSha256: text, facts: z.array(fact) }),
});
const snapshot = z.object({
  canonicalRevision: z.number().int(), active: release.nullable(), live: release.nullable(),
});
export type OverviewSnapshot = z.infer<typeof snapshot>;
export type ReviewFact = z.infer<typeof fact>;
type Target = { careerId: string; userId: string };

function endpoint({ careerId, userId }: Target) {
  if (!userId || !/^[a-z0-9-]+$/.test(careerId)) throw new Error('Check the selected career and account.');
  return '/admin/career-overview-facts/' + careerId;
}

export async function readOverview(target: Target): Promise<OverviewSnapshot> {
  const data = await xtaraApi.get<unknown>(endpoint(target), { expectedUserId: target.userId, cache: 'no-store' });
  const parsed = snapshot.safeParse(data);
  if (!parsed.success) throw new Error('The overview response could not be verified.');
  const { active, live } = parsed.data;
  for (const item of [active, live]) {
    if (item && (item.career_id !== target.careerId || item.facts.careerId !== target.careerId
      || (item === live) !== (item.state === 'live'))) {
      throw new Error('The overview does not match this career or release state.');
    }
  }
  return parsed.data;
}

export function currentOverview({ active, live, canonicalRevision }: OverviewSnapshot) {
  return !!active && active.canonical_revision === canonicalRevision
    && active.previous_id === (live?.id ?? null) && active.facts.facts.length > 0;
}

export async function decideOverview(target: Target, before: OverviewSnapshot,
  action: 'approve' | 'promote', note: string) {
  const row = before.active;
  const approve = action === 'approve';
  if (!row || !currentOverview(before) || row.career_id !== target.careerId
    || row.state !== (approve ? 'draft' : 'approved') || (approve && !note.trim())) {
    throw new Error('Review the current overview and provide a decision.');
  }
  const body = { action, releaseId: row.id, lockVersion: row.lock_version, checksum: row.checksum,
    ...(approve ? { reviewNote: note.trim() } : {}) };
  await xtaraApi.post(endpoint(target), body, { expectedUserId: target.userId });
  const after = await readOverview(target);
  const saved = approve ? after.active : after.live;
  if (saved?.id !== row.id || saved.checksum !== row.checksum || saved.lock_version !== row.lock_version + 1
    || saved.state !== (approve ? 'approved' : 'live') || (!approve && after.active)
    || JSON.stringify(saved.facts) !== JSON.stringify(row.facts)) {
    throw new Error('The latest release could not be confirmed. Reload before taking another action.');
  }
  return after;
}
