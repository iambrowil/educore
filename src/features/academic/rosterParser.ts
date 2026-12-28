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

export const ROSTER_PARSER_VERSION = 'roster-2';
export const MAX_ROSTER_ROWS = 500;

const SUFFIXES = new Set(['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv', 'v']);
/** Words that usually begin a Filipino or Spanish compound surname. */
const PARTICLES = new Set(['de', 'del', 'dela', 'delas', 'delos', 'la', 'las', 'los', 'san', 'santa', 'santo', 'sta.', 'sto.', 'van', 'von', 'da']);

function clean(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** A single letter, or letters with a period: "D.", "V.", "Q". */
function isInitial(part: string): boolean {
  return /^\p{L}\.?$/u.test(part);
}

function splitSuffix(parts: string[]): { names: string[]; suffix: string; warning?: string } {
  const copy = [...parts];
  const last = (copy.at(-1) ?? '').replace(/,$/, '');
  const key = last.toLowerCase();
  // "V." is a middle initial, never the suffix V.
  if (!SUFFIXES.has(key)) return { names: copy, suffix: '' };
  return {
    names: copy.slice(0, -1).map((part) => part.replace(/,$/, '')),
    suffix: last,
    warning: key === 'v' ? '"V" was read as a suffix; confirm it is not a middle initial.' : undefined,
  };
}

/** Index where the trailing surname starts, keeping particles with it. */
function trailingNameStart(names: string[]): number {
  let start = names.length - 1;
  while (start > 1 && PARTICLES.has(names[start - 1].toLowerCase())) start -= 1;
  return start;
}

function parseSurnameFirst(sourceLine: string, lineNumber: number): ParsedRosterRow {
  const comma = sourceLine.indexOf(',');
  const warnings: string[] = [];
  if (comma < 1 || comma === sourceLine.length - 1) {
    return { id: String(lineNumber), sourceLine, lineNumber, firstName: '', middleName: '', lastName: '', suffix: '', warnings: ['Expected: Surname, Given Name Middle Name/Initial.'] };
  }

  let lastName = clean(sourceLine.slice(0, comma));
  let rest = clean(sourceLine.slice(comma + 1));
  // "Garcia, Jr., Pedro" and "Garcia Jr., Pedro" both occur in school lists.
  let leadingSuffix = '';
  const [beforeSecond, ...afterSecond] = rest.split(',');
  if (afterSecond.length > 0 && SUFFIXES.has(beforeSecond.trim().toLowerCase())) {
    leadingSuffix = beforeSecond.trim();
    rest = clean(afterSecond.join(' '));
  }
  const surnameParts = splitSuffix(lastName.split(' '));
  if (surnameParts.suffix && surnameParts.names.length > 0) {
    lastName = surnameParts.names.join(' ');
    leadingSuffix = surnameParts.suffix;
  }

  const split = splitSuffix(rest.split(' ').filter(Boolean));
  const suffix = split.suffix || leadingSuffix;
  if (split.warning) warnings.push(split.warning);
  const names = split.names;
  let firstName = names[0] ?? '';
  let middleName = '';
  if (names.length > 1 && isInitial(names[names.length - 1])) {
    firstName = names.slice(0, -1).join(' ');
    middleName = names[names.length - 1];
  } else if (names.length > 1) {
    const start = trailingNameStart(names);
    firstName = names.slice(0, start).join(' ');
    middleName = names.slice(start).join(' ');
    warnings.push('Confirm where the given name ends and the middle name begins.');
  }
  if (!firstName) warnings.push('Given name is missing.');
  if (!lastName) warnings.push('Surname is missing.');
  if (rest.includes(',')) warnings.push('Unexpected comma; verify the parsed name.');
  return { id: String(lineNumber), sourceLine, lineNumber, firstName, middleName, lastName, suffix, warnings };
}

function parseGivenFirst(sourceLine: string, lineNumber: number): ParsedRosterRow {
  const warnings: string[] = ['Given-name-first format can misread compound surnames; verify every parsed surname.'];
  const split = splitSuffix(clean(sourceLine).split(' ').filter(Boolean));
  const { names, suffix } = split;
  if (split.warning) warnings.push(split.warning);
  if (names.length < 2) {
    warnings.push('Enter at least a given name and surname.');
    return { id: String(lineNumber), sourceLine, lineNumber, firstName: names[0] ?? '', middleName: '', lastName: '', suffix, warnings };
  }
  const lastStart = trailingNameStart(names);
  const given = names.slice(0, lastStart);
  const hasMiddle = given.length > 1;
  return {
    id: String(lineNumber), sourceLine, lineNumber,
    firstName: hasMiddle ? given.slice(0, -1).join(' ') : given[0],
    middleName: hasMiddle ? given[given.length - 1] : '',
    lastName: names.slice(lastStart).join(' '), suffix, warnings,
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
    .map((sourceLine, index) => ({ sourceLine, line: format === 'columns' ? sourceLine.replace(/ +$/, '') : sourceLine.trim(), lineNumber: index + 1 }))
    .filter(({ line }) => line.trim().length > 0)
    .map(({ sourceLine, line: rawLine, lineNumber }) => {
      // Drop list numbering such as "1. " or "12) "; sourceLine keeps it.
      const line = rawLine.replace(/^\d{1,3}[.)]\s+/, '');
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
    .join('|');
}

/** Looser key for "possible duplicate": surname and given name only. */
export function rosterPersonKey(row: Pick<ParsedRosterRow, 'firstName' | 'lastName'>): string {
  return `${clean(row.lastName).toLocaleLowerCase()}|${clean(row.firstName).toLocaleLowerCase()}`;
}
