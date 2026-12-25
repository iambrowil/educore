export interface EnrollmentIssueCsvRow {
  rowNumber: number;
  student_number: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  suffix: string;
  errors: string[];
}

const HEADERS = [
  'Excel row',
  'Student number',
  'First name',
  'Middle name',
  'Last name',
  'Suffix',
  'Validation issue',
];

function csvCell(value: unknown): string {
  const raw = String(value ?? '');
  // Spreadsheet applications may interpret formulas even when preceded by
  // whitespace or control characters. Prefix the entire cell before quoting.
  const safe = /^[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildEnrollmentIssuesCsv(rows: EnrollmentIssueCsvRow[]): string {
  const records: unknown[][] = [
    HEADERS,
    ...rows.map((row) => [
      row.rowNumber,
      row.student_number,
      row.first_name,
      row.middle_name,
      row.last_name,
      row.suffix,
      row.errors.join(' '),
    ]),
  ];
  return '\\uFEFF' + records.map((record) => record.map(csvCell).join(',')).join('\\r\\n');
}
