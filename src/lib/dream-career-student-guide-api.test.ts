import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/lib/api/client', () => ({ xtaraApi: { get: mocks.get } }));

import {
  getDreamCareerStudentContext,
  getDreamCareerStudentGuide,
} from './dream-career-student-guide-api';

describe('Dream Career Student Guide API adapter', () => {
  beforeEach(() => {
    mocks.get.mockResolvedValue({});
  });

  it('requests the public guide by accepted career ID and optional location without a catalogue limit', async () => {
    await getDreamCareerStudentGuide('data/engineer', {
      locale: 'en',
      location: { city: 'Kochi', state: 'Kerala', country: 'India' },
    });

    expect(mocks.get).toHaveBeenCalledWith(
      '/api/v1/dream-careers/data%2Fengineer/student-guide?locale=en&city=Kochi&state=Kerala&country=India',
      expect.objectContaining({ signal: undefined }),
    );
    expect(mocks.get.mock.calls[0][0]).not.toContain('limit=100');
  });

  it('requests the localized saved screen for the current account', async () => {
    await getDreamCareerStudentContext('data/engineer', { expectedUserId: 'learner', screenLocale: 'ta' });
    expect(mocks.get).toHaveBeenCalledWith(
      '/api/v1/me/dream-careers/data%2Fengineer/student-context?screen=1&locale=ta&visuals=1',
      expect.objectContaining({ expectedUserId: 'learner' }),
    );
  });

  it.each([{ schemaVersion: 2 }, { schemaVersion: 1, sections: [{ id: 'study' }] }])('keeps legacy context when the optional screen is incompatible', async screen => {
    mocks.get.mockResolvedValueOnce({ careerId: 'data-engineer', saved: true, screen });
    expect(await getDreamCareerStudentContext('data-engineer', { screenLocale: 'en' })).toEqual({
      careerId: 'data-engineer', saved: true, screen: undefined,
    });
  });

  it('retains approved media on the hero and nested specialization after parsing the actual wire format', async () => {
    const art = { url: 'https://xtara.ai/xtara-service/api/v1/media/images/approved', alt: 'Medicine' };
    const child = { url: 'http://127.0.0.1:4012/api/v1/media/images/cardio', alt: 'Cardiology' };
    const screen = { schemaVersion: 1, careerId: 'doctor', locale: 'en', title: 'Medicine', summary: '', englishFallback: false,
      illustration: art, tabs: [{ id: 'specializations', title: 'Specializations', sectionIds: ['specializations'] }],
      sections: [{ id: 'specializations', title: 'Specializations', blocks: [{ kind: 'specializations', title: 'Specializations',
        items: [{ id: 'cardiologist', title: 'Cardiology', overview: 'Heart health', illustration: child }] }] }] };
    mocks.get.mockResolvedValueOnce({ careerId: 'doctor', screen });
    expect((await getDreamCareerStudentContext('doctor', { screenLocale: 'en' })).screen).toEqual(screen);
  });

  it('requests signed-in context through its separate authenticated operation', async () => {
    await getDreamCareerStudentContext('data/engineer');

    expect(mocks.get).toHaveBeenCalledWith(
      '/api/v1/me/dream-careers/data%2Fengineer/student-context',
      expect.objectContaining({ signal: undefined }),
    );
  });
  it('includes explicit grade so different learner contexts use different requests', async () => {
    await getDreamCareerStudentGuide('adult-education-specialist', { locale: 'en', grade: 'grade9' });
    expect(mocks.get).toHaveBeenCalledWith('/api/v1/dream-careers/adult-education-specialist/student-guide?locale=en&grade=grade9', expect.anything());
  });

});

describe('opt-in public screen', () => {
  const screen = { schemaVersion: 1, careerId: 'doctor', title: 'Medicine', summary: '', grade: 'grade10',
    locale: 'en', englishFallback: false, sections: [{ id: 'study', title: 'Study', blocks: [{ kind: 'text', text: 'Study example' }] }] };
  const guide = { careerId: 'doctor' };
  const request = { locale: 'en', grade: 'grade10', screen: true } as const;

  it('uses the public guide path and keeps both the guide and the requested screen', async () => {
    mocks.get.mockResolvedValueOnce({ career: { id: 'doctor' }, guide, screen });
    const result = await getDreamCareerStudentGuide('doctor', request);
    expect(mocks.get).toHaveBeenLastCalledWith('/api/v1/dream-careers/doctor/student-guide?locale=en&grade=grade10&screen=1', { signal: undefined });
    expect(result.guide).toEqual(guide);
    expect(result.screen).toEqual(screen);
  });

  it.each([undefined, { ...screen, schemaVersion: 2 }, { ...screen, careerId: 'other' },
    { ...screen, grade: 'grade12' }, { ...screen, locale: 'ta' }, { ...screen, sections: [] },
    { ...screen, sections: [...screen.sections, ...screen.sections] }])('retains the guide when the screen is absent or mismatched', async value => {
    mocks.get.mockResolvedValueOnce({ career: { id: 'doctor' }, guide, screen: value });
    const result = await getDreamCareerStudentGuide('doctor', request);
    expect(result.screen).toBeUndefined();
    expect(result.guide).toEqual(guide);
  });
});

describe('Student Guide grade projection', () => {
  const id = 'adult-education-specialist';
  const scoped = (grade?: string) => ({grade, subjectIds: ['lang'], excludedSourceIds: []});
  const request = {locale: 'en', grade: 'grade9'} as const;
  const subject = (gradeIds: string[]) => ({subjectId:'lang', gradeFacets:[{id:'lesson', gradeIds}]});
  const response = (gradeScope: unknown, subjects: unknown[] = []) => ({
    career: {id}, guide: {careerId:id, howToGetThere: {subjects}}, gradeScope,
  });

  it.each([scoped('grade8'), scoped(), null, 'grade9'])('rejects incompatible scope %j before fallback', async scope => {
    mocks.get.mockResolvedValueOnce(response(scope));
    await expect(getDreamCareerStudentGuide(id, request)).rejects.toThrow(/grade/i);
  });

  it('rejects a different activity grade even when subject scope matches', async () => {
    mocks.get.mockResolvedValueOnce({...response(scoped('grade9')), activityScope:{grade:'grade8'}});
    await expect(getDreamCareerStudentGuide(id, request)).rejects.toThrow(/grade/i);
  });

  it('does not reuse a projected response when no grade was requested', async () => {
    mocks.get.mockResolvedValueOnce(response(scoped('grade9')));
    await expect(getDreamCareerStudentGuide(id, {locale:'en'})).rejects.toThrow(/grade/i);
  });

  it.each([scoped('grade9'),undefined])('rejects an out-of-grade facet with scope %j', async scope => {
    mocks.get.mockResolvedValueOnce(response(scope,[subject(['grade8'])]));
    await expect(getDreamCareerStudentGuide(id, {...request,screen:true})).rejects.toThrow(/grade/i);
  });

  it('retains correctly scoped shared facets, older guides and unspecified-grade responses', async () => {
    for(const scope of [scoped('grade9'),undefined]){
      const guide = response(scope,[subject(['grade8','grade9'])]);
      mocks.get.mockResolvedValueOnce(guide);
      await expect(getDreamCareerStudentGuide(id,request)).resolves.toEqual(guide);
    }
    const all = response(scoped(),[subject(['grade8']),subject(['grade9'])]);
    mocks.get.mockResolvedValueOnce(all);
    await expect(getDreamCareerStudentGuide(id,{locale:'en'})).resolves.toEqual(all);
  });
});
