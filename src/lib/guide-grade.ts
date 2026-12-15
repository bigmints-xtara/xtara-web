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
