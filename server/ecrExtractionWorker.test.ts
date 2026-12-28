import { describe, expect, it } from 'vitest';
import { matchRows, type ExtractedRow, type RosterStudent } from './ecrExtractionWorker.ts';

const roster: RosterStudent[] = [
  {
    id: 'student-1',
    student_number: 'S-001',
    first_name: 'Juan',
    middle_name: 'Santos',
    last_name: 'Dela Cruz',
    suffix: null,
    lrn: '123456789012',
  },
  {
    id: 'student-2',
    student_number: 'S-002',
    first_name: 'Maria',
    middle_name: null,
    last_name: 'Reyes',
    suffix: null,
    lrn: '123456789013',
  },
];

function row(overrides: Partial<ExtractedRow> = {}): ExtractedRow {
  return {
    sourcePage: 1,
    sourceRowNumber: 1,
    studentName: 'Dela Cruz, Juan Santos',
    studentNumber: 'S-001',
    lrn: '123456789012',
    quarterlyGrades: { Q1: 88 },
    finalGrade: 88,
    remark: 'Passed',
    confidence: 0.98,
    evidence: 'Dela Cruz, Juan Santos 88',
    ...overrides,
  };
}

describe('matchRows', () => {
  it('matches a surname-first ECR name to the enrolled roster', () => {
    const [matched] = matchRows([row()], roster);
    expect(matched.matchStatus).toBe('matched');
    expect(matched.matchedStudentId).toBe('student-1');
  });

  it('does not auto-match when the extracted identifier conflicts with the name', () => {
    const [matched] = matchRows([row({ studentNumber: 'S-002' })], roster);
    expect(matched.matchStatus).toBe('possible_match');
    expect(matched.matchedStudentId).toBeNull();
  });

  it('marks a second row for the same learner as a duplicate', () => {
    const results = matchRows([
      row({ sourceRowNumber: 1 }),
      row({ sourceRowNumber: 2 }),
    ], roster);
    expect(results[0].matchStatus).toBe('matched');
    expect(results[1].matchStatus).toBe('duplicate');
    expect(results[1].matchedStudentId).toBeNull();
  });

  it('does not auto-match an ambiguous duplicate learner name', () => {
    const duplicated = [
      roster[0],
      { ...roster[1], id: 'student-3', student_number: 'S-003', first_name: 'Juan', middle_name: 'Santos', last_name: 'Dela Cruz', lrn: '123456789014' },
    ];
    const [matched] = matchRows([row({ studentNumber: null, lrn: null })], duplicated);
    expect(matched.matchStatus).toBe('possible_match');
    expect(matched.matchedStudentId).toBeNull();
    expect(matched.matchCandidates).toHaveLength(2);
  });
});
