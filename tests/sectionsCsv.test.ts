import { describe, expect, it } from 'vitest';
import { buildSectionsCsv, type SectionCsvRow } from '../src/features/academic/sectionsCsv';

const row: SectionCsvRow = {
  section: 'Grade 7, "Rizal"',
  gradeLevel: 'Grade 7',
  schoolYear: '2026–2027',
  classAdviser: 'Teacher Santos',
  activeEnrollment: 38,
  capacity: 40,
  availableSeats: 2,
  status: 'active',
};

describe('section masterlist CSV export', () => {
  it('includes a UTF-8 BOM, headers, and CRLF records', () => {
    const csv = buildSectionsCsv([row]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(csv).toContain('"Section","Grade level","School year"');
  });

  it('quotes commas and escapes embedded quotation marks', () => {
    const csv = buildSectionsCsv([row]);
    expect(csv).toContain('"Grade 7, ""Rizal"""');
  });

  it.each([
    ['=HYPERLINK("https://example.invalid","open")'],
    ['+SUM(1,2)'],
    ['-1+2'],
    ['@SUM(A1:A2)'],
    ['\t=1+1'],
    ['\r=1+1'],
    ['\n=1+1'],
    ['   =1+1'],
  ])('neutralizes spreadsheet formula/control prefix: %s', (value) => {
    const csv = buildSectionsCsv([{ ...row, section: value }]);
    expect(csv).toContain(`"'${value.replace(/"/g, '""')}"`);
  });

  it('preserves ordinary values and formats numeric fields', () => {
    const csv = buildSectionsCsv([row]);
    expect(csv).toContain('"Teacher Santos","38","40","2","active"');
  });

  it('supports sections without a configured capacity', () => {
    const csv = buildSectionsCsv([{ ...row, capacity: 'No limit', availableSeats: 'No limit' }]);
    expect(csv).toContain('"No limit","No limit"');
  });

  it('returns headers when no filtered sections are available', () => {
    const csv = buildSectionsCsv([]);
    expect(csv.split('\r\n')).toHaveLength(1);
    expect(csv).toContain('"Status"');
  });
});
