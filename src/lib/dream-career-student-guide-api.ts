import { matchesGuideGrade } from '@/lib/guide-grade';
import { parseSavedCareerScreen } from '@/lib/saved-career-screen';
import { xtaraApi } from '@/lib/api/client';
import { xtaraApiOperationPath } from '@/lib/api/generated/xtara-api-operations';
import type {
  CareerStudentContextResponse,
  DreamCareerGuideLocale,
  DreamCareerStudentGuideResponse,
} from '@/types/dream-career-student-guide';

// Check the raw wire document before schema parsing strips extension fields.
// The three digests describe this reply only, never a merge of cached records.
async function presentationDigest(value: unknown): Promise<string> {
  const stable = (data: unknown): string => {
    if (Array.isArray(data)) return '[' + data.map(stable).join(',') + ']';
    if (!data || typeof data !== 'object') return JSON.stringify(data);
    return '{' + Object.entries(data).sort(([a], [b]) => a.localeCompare(b, 'en'))
      .map(([key, v]) => JSON.stringify(key) + ':' + stable(v)).join(',') + '}';
  };
  const bytes = new TextEncoder().encode(stable(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function getDreamCareerStudentGuide(
  careerId: string,
  options: {
    locale: DreamCareerGuideLocale;
    screen?: boolean;
    recovery?: boolean;
    grade?: import('@/types/dream-career-student-guide').StudentGuideGrade;
    location?: { city?: string; state?: string; country?: string };
    signal?: AbortSignal;
  },
): Promise<DreamCareerStudentGuideResponse> {
  const path = xtaraApiOperationPath('getDreamCareersCareerIdStudentGuide', { careerId });
  const query = new URLSearchParams({ locale: options.locale });
  appendLocation(query, options.location);
  if (options.grade) query.set('grade', options.grade);
  if (options.screen) query.set('screen', '1');
  const response = await xtaraApi.get<DreamCareerStudentGuideResponse>(`${path}?${query.toString()}`, {
    signal: options.signal,
  });
  if (!matchesGuideGrade(response, options.grade)) throw new Error('Student Guide grade mismatch.');
  if (!response.screen) return response;
  const screen = options.screen ? parseSavedCareerScreen(response.screen) : undefined;
  const valid = screen && screen.careerId === careerId && response.career.id === careerId
    && screen.locale === options.locale && screen.grade === options.grade
    && new Set(screen.sections.map(section => section.id)).size === screen.sections.length;
  if (valid && options.recovery) {
    const { binding, ...body } = response.screen;
    if (!binding) return { ...response, screen: undefined };
    const { compositionId, ...identity } = binding;
    if (await presentationDigest(identity) !== compositionId ||
      await presentationDigest(body) !== binding.screenSha256 ||
      await presentationDigest(response.guide) !== binding.guideSha256) return { ...response, screen: undefined };
  }
  return { ...response, screen: valid ? screen : undefined };
}

export async function getDreamCareerStudentContext(
  careerId: string,
  options: { signal?: AbortSignal; expectedUserId?: string; screenLocale?: DreamCareerGuideLocale } = {},
): Promise<CareerStudentContextResponse> {
  const path = xtaraApiOperationPath('getMeDreamCareersCareerIdStudentContext', { careerId });
  const query = options.screenLocale ? `?${new URLSearchParams({ screen: '1', locale: options.screenLocale, visuals: '1' })}` : '';
  const context = await xtaraApi.get<CareerStudentContextResponse>(path + query, { signal: options.signal, expectedUserId: options.expectedUserId });
  return context.screen ? { ...context, screen: parseSavedCareerScreen(context.screen) } : context;
}

function appendLocation(
  query: URLSearchParams,
  location: { city?: string; state?: string; country?: string } | undefined,
) {
  if (!location) return;
  for (const key of ['city', 'state', 'country'] as const) {
    const value = location[key]?.trim();
    if (value) query.set(key, value);
  }
}
