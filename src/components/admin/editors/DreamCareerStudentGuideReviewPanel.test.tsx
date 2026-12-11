import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import fixture from '@/components/careers/__fixtures__/grade-facet-client.json';
import type { DreamCareerStudentGuideV1 } from '@/types/dream-career-student-guide';
import { StudentGuideDocument } from './DreamCareerStudentGuideReviewPanel';

it('exposes each exact facet grade, source IDs and saved review path independently', () => {
  const guide = fixture.cases.grade9.response.guide as DreamCareerStudentGuideV1;
  render(<StudentGuideDocument guide={guide} />);
  expect(screen.getByText('Adapt a short explanation to its intended reader.')).toBeVisible();
  expect(screen.getByText('Organise counts and use a display to explain a difference.')).toBeVisible();
  for (const [index, subject] of guide.howToGetThere.subjects.entries()) {
    const facet = subject.gradeFacets![0];
    const metadata = screen.getByText((_, element) => element?.tagName === 'P' && Boolean(element.textContent?.includes(`studentGuide.howToGetThere.subjects.${index}.gradeFacets.0.guidance`)));
    expect(metadata).toHaveTextContent('grade9');
    expect(metadata).toHaveTextContent(facet.sourceIds[0]);
  }
});
