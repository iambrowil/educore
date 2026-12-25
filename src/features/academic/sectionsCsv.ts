export interface SectionCsvRow {
  section: string;
  gradeLevel: string;
  schoolYear: string;
  classAdviser: string;
  activeEnrollment: number;
  capacity: number | 'No limit';
  availableSeats: number | 'No limit';
  status: string;
}

const HEADERS = [
  'Section',
  'Grade level',
  'School year',
  'Class adviser',
  'Active enrollment',
  'Capacity',
  'Available seats',
  'Status',
] as const;

/**
 * Prefixes spreadsheet formula/control-character initiators before CSV quoting.
 * This protects exported school data when opened in spreadsheet applications.
 */
function csvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  const formulaOrControlPrefix = /^[\u0000-\u0020]*[=+\-@]/.test(raw)
    || /^[\t\r\n]/.test(raw);
  const safe = formulaOrControlPrefix ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildSectionsCsv(rows: readonly SectionCsvRow[]): string {
  const records = [
    HEADERS,
    ...rows.map((row) => [
      row.section,
      row.gradeLevel,
      row.schoolYear,
      row.classAdviser,
      row.activeEnrollment,
      row.capacity,
      row.availableSeats,
      row.status,
    ]),
  ];

  const csv = records
    .map((record) => record.map(csvCell).join(','))
    .join('\r\n');

  return `\uFEFF${csv}`;
}
