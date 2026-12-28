export type RosterNameFormat = 'surname-first' | 'given-first' | 'columns';

export interface ParsedRosterRow {
  id: string;
  sourceLine: string;
  lineNumber: number;
  firstName: string;
  middleName: string;
  lastName: string;
  suffix: string;
  warnings: string[];
}

const SUFFIXES = new Set(['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv', 'v']);

function clean(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function splitSuffix(parts: string[]): { names: string[]; suffix: string } {
  const copy = [...parts];
  const last = copy.at(-1) ?? '';
  if (SUFFIXES.has(last.toLowerCase().replace(/,$/, ''))) {
    return { names: copy.slice(0, -1), suffix: last.replace(/,$/, '') };
  }
  return { names: copy, suffix: '' };
}

function parseSurnameFirst(sourceLine: string, lineNumber: number): ParsedRosterRow {
  const comma = sourceLine.indexOf(',');
  const warnings: string[] = [];
  if (comma < 1 || comma === sourceLine.length - 1) {
    return { id: String(lineNumber), sourceLine, lineNumber, firstName: '', middleName: '', lastName: '', suffix: '', warnings: ['Expected: Surname, Given Name Middle Name/Initial.'] };
  }

  const lastName = clean(sourceLine.slice(0, comma));
  const nameParts = clean(sourceLine.slice(comma + 1)).split(' ').filter(Boolean);
  const { names, suffix } = splitSuffix(nameParts);
  const firstName = names[0] ?? '';
  const middleName = names.slice(1).join(' ');
  if (!firstName) warnings.push('Given name is missing.');
  if (!lastName) warnings.push('Surname is missing.');
  if (lastName.includes(',')) warnings.push('Surname contains a comma; verify the parsed name.');
  return { id: String(lineNumber), sourceLine, lineNumber, firstName, middleName, lastName, suffix, warnings };
}

function parseGivenFirst(sourceLine: string, lineNumber: number): ParsedRosterRow {
  const warnings: string[] = ['Given-name-first format can misread compound surnames; verify every parsed surname.'];
  const parts = clean(sourceLine).split(' ').filter(Boolean);
  const { names, suffix } = splitSuffix(parts);
  if (names.length < 2) {
    warnings.push('Enter at least a given name and surname.');
    return { id: String(lineNumber), sourceLine, lineNumber, firstName: names[0] ?? '', middleName: '', lastName: '', suffix, warnings };
  }
  return {
    id: String(lineNumber), sourceLine, lineNumber,
    firstName: names[0], middleName: names.length > 2 ? names.slice(1, -1).join(' ') : '',
    lastName: names.at(-1) ?? '', suffix, warnings,
  };
}

function parseColumns(sourceLine: string, lineNumber: number): ParsedRosterRow {
  const columns = sourceLine.split('\t').map(clean);
  const [lastName = '', firstName = '', middleName = '', suffix = ''] = columns;
  const warnings: string[] = [];
  if (columns.length < 2) warnings.push('Use tab-separated columns: Surname, Given Name, Middle Name/Initial, Suffix.');
  if (!lastName || !firstName) warnings.push('Surname and given name are required.');
  if (columns.length > 4) warnings.push('Extra columns were ignored. Confirm the source column order.');
  return { id: String(lineNumber), sourceLine, lineNumber, firstName, middleName, lastName, suffix, warnings };
}

export function parseRosterText(text: string, format: RosterNameFormat): ParsedRosterRow[] {
  return text
    .split(/\r?\n/)
    .map((sourceLine, index) => ({ sourceLine, line: sourceLine.trim(), lineNumber: index + 1 }))
    .filter(({ line }) => line.length > 0)
    .map(({ sourceLine, line, lineNumber }) => {
      const parsed = format === 'given-first'
        ? parseGivenFirst(line, lineNumber)
        : format === 'columns'
          ? parseColumns(line, lineNumber)
          : parseSurnameFirst(line, lineNumber);
      return { ...parsed, sourceLine };
    });
}

export function rosterNameKey(row: Pick<ParsedRosterRow, 'firstName' | 'middleName' | 'lastName' | 'suffix'>): string {
  return [row.lastName, row.firstName, row.middleName, row.suffix]
    .map((part) => clean(part).toLocaleLowerCase())
    .filter(Boolean)
    .join('|');
}
