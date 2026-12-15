import type { DreamCareerStudentGuideResponse, StudentGuideGrade } from '@/types/dream-career-student-guide';

// Older responses may carry grade facets without an explicit scope.
export function matchesGuideGrade(response: DreamCareerStudentGuideResponse, grade?: StudentGuideGrade): boolean {
  const scope = response.gradeScope;
  if (scope !== undefined && (!scope || typeof scope !== 'object' || Array.isArray(scope) || scope.grade !== grade)) {
    return false;
  }
  if (response.activityScope && response.activityScope.grade !== grade) return false;
  if (!grade) return true;
  const subjects = response.guide?.howToGetThere?.subjects ?? [];
  return Array.isArray(subjects) && subjects.every(subject => {
    const facets = subject?.gradeFacets;
    return facets === undefined || (Array.isArray(facets) && facets.length > 0 &&
      facets.every(facet => Array.isArray(facet?.gradeIds) && facet.gradeIds.includes(grade)));
  });
}

// A binding identifies a single server response. Never use it to join an
// independently fetched overview, or to suppress individual rows by title.
export function matchesStudyRecovery(current: DreamCareerStudentGuideResponse, next: DreamCareerStudentGuideResponse,
  careerId: string, locale: string, grade?: StudentGuideGrade): boolean {
  const screen = next.screen;
  const proof = screen?.binding;
  const source = current.guide.provenance?.sourceVersion;
  if (!proof || !screen || !source || !matchesGuideGrade(next, grade) ||
    current.career.id !== careerId || next.career.id !== careerId || next.guide.careerId !== careerId ||
    next.guide.provenance?.sourceVersion !== source || proof.sourceVersion !== source ||
    screen.careerId !== careerId || screen.locale !== locale || screen.grade !== grade ||
    proof.careerId !== careerId || proof.locale !== locale || proof.grade !== grade ||
    !screen.sections.some(section => section.id === 'study' &&
      section.blocks.some(block => block.kind !== 'action' && block.kind !== 'heading'))) return false;
  const scope = next.activityScope;
  return !scope || (scope.decisionSha256 === proof.decisionSha256 && scope.projectedGuideSha256 === proof.guideSha256);
}
