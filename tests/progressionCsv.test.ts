import { describe, expect, it } from 'vitest';
import { buildProgressionCsv, progressionCsvCell } from '../src/features/academic/progressionCsv';

describe('progression CSV exports', () => {
  it('writes headers and records with real CRLF row separators', () => {
    const csv = buildProgressionCsv(
      ['Student number', 'Learner'],
      [['2026-001', 'Santos, Maria'], ['2026-002', 'Reyes']],
    );

    expect(csv).toBe(
      '"Student number","Learner"\r\n"2026-001","Santos, Maria"\r\n"2026-002","Reyes"',
    );
    expect(csv).not.toContain('\\r\\n');
  });

  it('quotes commas, quotes, and protects spreadsheet formula prefixes', () => {
    expect(progressionCsvCell('Santos, "Maria"')).toBe('"Santos, ""Maria"""');
    expect(progressionCsvCell('=HYPERLINK("https://bad.example")'))
      .toBe('"\'=HYPERLINK(""https://bad.example"")"');
    expect(progressionCsvCell('-1')).toBe('"\'-1"');
  });

  it('handles empty reports without emitting fake rows', () => {
    expect(buildProgressionCsv(['A', 'B'], [])).toBe('"A","B"');
  });
});
