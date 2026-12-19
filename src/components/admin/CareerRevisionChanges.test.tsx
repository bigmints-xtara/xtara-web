import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { CareerContentVersion } from '@/lib/career-content-versions';
import CareerRevisionChanges from './CareerRevisionChanges';

const live: CareerContentVersion = {
  id: 'v1', collectionName: 'future_directions', recordId: 'arts', status: 'live', revision: 1,
  schemaVersion: 1, lockVersion: 1, basedOnVersionId: null, createdAt: '', updatedAt: '', createdBy: '', updatedBy: '',
  content: { version: 1, status: 'published', gradeGuidance: { en: { grade8: ['Draw a map.'] } }, roleIds: ['artist', 'designer'] },
};
const proposed: CareerContentVersion = { ...live, id: 'v2', status: 'inReview', revision: 2 };

it('labels each changed grade, removal and added language but omits unchanged text and bookkeeping', () => {
  const content = { status: 'draft', version: 2, gradeGuidance: { en: { grade8: ['Sketch a map.'] }, hi: { grade9: ['चित्र'] } }, roleIds: ['artist'] };
  render(<CareerRevisionChanges published={live} proposed={{ ...proposed, content }} />);
  expect(screen.getByText('3 changed fields')).toBeVisible();
  expect(screen.getByText('English · Grade 8 · Item 1')).toBeVisible();
  expect(screen.getByText('Draw a map.')).toBeVisible();
  expect(screen.getByText('Sketch a map.')).toBeVisible();
  expect(screen.getByText('Hindi · Grade 9 · Item 1')).toBeVisible();
  expect(screen.getByText('Removed')).toBeVisible();
  expect(screen.getByText('designer')).toBeVisible();
  expect(screen.queryByText('artist')).toBeNull();
});

it('distinguishes an unchanged proposal from a missing or unrelated baseline', () => {
  const { rerender } = render(<CareerRevisionChanges published={live} proposed={proposed} />);
  expect(screen.getByText('No content changes in this revision.')).toBeVisible();
  rerender(<CareerRevisionChanges published={{ ...live, recordId: 'science' }} proposed={proposed} />);
  expect(screen.getByRole('status')).toHaveTextContent('No published revision');
  expect(screen.queryByText('Draw a map.')).toBeNull();
});
