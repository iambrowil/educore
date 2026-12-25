import { describe, expect, it } from 'vitest';
import { buildEnrollmentIssuesCsv, type EnrollmentIssueCsvRow } from '../src/features/academic/enrollmentIssuesCsv';

const issue = (overrides: Partial<EnrollmentIssueCsvRow> = {}): EnrollmentIssueCsvRow => ({
  rowNumber: 2,
  student_number: '2026-0002',
  first_name: 'Alex',
  middle_name: '',
  last_name: 'Learner',
  suffix: '',
  errors: ['Duplicate student number'],
  ...overrides,
});

describe('buildEnrollmentIssuesCsv', () => {
  it('includes a UTF-8 BOM, headers, and CRLF line endings', () => {
    const csv = buildEnrollmentIssuesCsv([issue()]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Excel row","Student number","First name"');
    expect(csv).toContain('\r\n');
  });

  it('quotes commas and escapes embedded quotes', () => {
    const csv = buildEnrollmentIssuesCsv([issue({ first_name: 'Alex, Jr.', errors: ['Contains "quoted" text'] })]);
    expect(csv).toContain('"Alex, Jr."');
    expect(csv).toContain('"Contains ""quoted"" text"');
  });

  it.each(['=HYPERLINK("https://bad.example","click")', '+SUM(1,2)', '-1+2', '@SUM(A1:A2)', '  =1+1', '\t=1+1', '\r@SUM(A1:A2)'])(
    'neutralizes spreadsheet formula prefix %s',
    (value) => {
      const csv = buildEnrollmentIssuesCsv([issue({ first_name: value })]);
      expect(csv).toContain(`"'${value.replace(/"/g, '""')}"`);
    },
  );

  it('keeps ordinary values unchanged and handles an empty issue list', () => {
    const csv = buildEnrollmentIssuesCsv([issue()]);
    expect(csv).toContain('"Alex"');
    expect(buildEnrollmentIssuesCsv([])).toBe('\uFEFF' + '"Excel row","Student number","First name","Middle name","Last name","Suffix","Validation issue"');
  });
});
