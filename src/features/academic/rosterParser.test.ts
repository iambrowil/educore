import { describe, expect, it } from 'vitest';
import { parseRosterText, rosterNameKey } from './rosterParser';

describe('parseRosterText', () => {
  it('keeps compound surnames intact in the recommended surname-first format', () => {
    const [row] = parseRosterText('Dela Cruz, Juan D.', 'surname-first');
    expect(row).toMatchObject({ lastName: 'Dela Cruz', firstName: 'Juan', middleName: 'D.', suffix: '' });
    expect(row.warnings).toEqual([]);
  });

  it('recognizes suffixes without mixing them into the middle name', () => {
    const [row] = parseRosterText('Garcia, Pedro Antonio Jr.', 'surname-first');
    expect(row).toMatchObject({ lastName: 'Garcia', firstName: 'Pedro', middleName: 'Antonio', suffix: 'Jr.' });
  });

  it('flags malformed surname-first rows instead of guessing', () => {
    const [row] = parseRosterText('Juan Dela Cruz', 'surname-first');
    expect(row.warnings.length).toBeGreaterThan(0);
    expect(row.lastName).toBe('');
  });

  it('flags given-first rows because compound surnames are ambiguous', () => {
    const [row] = parseRosterText('Juan D. Dela Cruz', 'given-first');
    expect(row).toMatchObject({ firstName: 'Juan', middleName: 'D.', lastName: 'Dela Cruz' });
    expect(row.warnings[0]).toContain('compound surnames');
  });

  it('maps tab-separated columns in the documented order', () => {
    const [row] = parseRosterText('Dela Cruz\tJuan\tD.\tJr.', 'columns');
    expect(row).toMatchObject({ lastName: 'Dela Cruz', firstName: 'Juan', middleName: 'D.', suffix: 'Jr.' });
    expect(row.warnings).toEqual([]);
  });

  it('preserves the original source line for review evidence', () => {
    const [row] = parseRosterText('  Dela Cruz, Juan D.  ', 'surname-first');
    expect(row.sourceLine).toBe('  Dela Cruz, Juan D.  ');
  });

  it('normalizes names for duplicate comparison', () => {
    const [row] = parseRosterText('  Dela Cruz,  JUAN D. ', 'surname-first');
    expect(rosterNameKey(row)).toBe('dela cruz|juan|d.|');
  });

  it('warns instead of silently splitting multi-word given names', () => {
    const [row] = parseRosterText('Santos, Maria Clara Reyes', 'surname-first');
    expect(row).toMatchObject({ lastName: 'Santos', firstName: 'Maria Clara', middleName: 'Reyes' });
    expect(row.warnings.join(' ')).toContain('given name ends');
  });

  it('keeps a compound middle name together', () => {
    const [row] = parseRosterText('Santos, Juan Dela Cruz', 'surname-first');
    expect(row).toMatchObject({ firstName: 'Juan', middleName: 'Dela Cruz' });
  });

  it('reads "V." as a middle initial and bare "V" as a flagged suffix', () => {
    const [initial, suffix] = parseRosterText('Cruz, Ana V.\nCruz, Ben V', 'surname-first');
    expect(initial).toMatchObject({ firstName: 'Ana', middleName: 'V.', suffix: '' });
    expect(suffix.suffix).toBe('V');
    expect(suffix.warnings.length).toBeGreaterThan(0);
  });

  it('moves a suffix written beside the surname', () => {
    const rows = parseRosterText('Garcia Jr., Pedro\nGarcia, Jr., Pedro', 'surname-first');
    for (const row of rows) expect(row).toMatchObject({ lastName: 'Garcia', firstName: 'Pedro', suffix: 'Jr.' });
  });

  it('strips list numbering but keeps the source line and line numbers', () => {
    const [row] = parseRosterText('\n2. Dela Cruz, Juan D.', 'surname-first');
    expect(row).toMatchObject({ lastName: 'Dela Cruz', lineNumber: 2, sourceLine: '2. Dela Cruz, Juan D.' });
  });

  it('does not shift columns when the surname cell is empty', () => {
    const [row] = parseRosterText('\tJuan\tD.', 'columns');
    expect(row).toMatchObject({ lastName: '', firstName: 'Juan' });
    expect(row.warnings.length).toBeGreaterThan(0);
  });
});
