import { describe, expect, it } from 'vitest';
import {
  assertCompleteEvidenceMatrix,
  GradeSubmissionError,
} from './gradeSubmission';

describe('assertCompleteEvidenceMatrix', () => {
  const students = ['s1', 's2'];
  const items = ['a1', 'a2'];
  const complete = [
    { student_id: 's1', assessment_item_id: 'a1' },
    { student_id: 's1', assessment_item_id: 'a2' },
    { student_id: 's2', assessment_item_id: 'a1' },
    { student_id: 's2', assessment_item_id: 'a2' },
  ];

  it('accepts one explicit evidence row for every learner and assessment', () => {
    expect(() => assertCompleteEvidenceMatrix(students, items, complete)).not.toThrow();
  });

  it('rejects missing learner-assessment evidence', () => {
    expect(() => assertCompleteEvidenceMatrix(students, items, complete.slice(1)))
      .toThrow(GradeSubmissionError);
  });

  it('rejects duplicate evidence even when row count looks complete', () => {
    const rows = [...complete.slice(0, 3), complete[2]];
    expect(() => assertCompleteEvidenceMatrix(students, items, rows))
      .toThrow(/Duplicate saved evidence/);
  });

  it('rejects evidence for a learner outside the active roster', () => {
    const rows = [...complete.slice(0, 3), { student_id: 'outsider', assessment_item_id: 'a2' }];
    expect(() => assertCompleteEvidenceMatrix(students, items, rows))
      .toThrow(/outside the active class roster/);
  });

  it('rejects evidence for an assessment outside the active offering', () => {
    const rows = [...complete.slice(0, 3), { student_id: 's2', assessment_item_id: 'other' }];
    expect(() => assertCompleteEvidenceMatrix(students, items, rows))
      .toThrow(/outside the active class roster/);
  });

  it('rejects duplicate roster or assessment identifiers', () => {
    expect(() => assertCompleteEvidenceMatrix(['s1', 's1'], items, complete))
      .toThrow(/duplicate IDs/);
    expect(() => assertCompleteEvidenceMatrix(students, ['a1', 'a1'], complete))
      .toThrow(/duplicate IDs/);
  });
});
