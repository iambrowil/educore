export function progressionCsvCell(value: unknown): string {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildProgressionCsv(headers: unknown[], rows: unknown[][]): string {
  return [headers, ...rows]
    .map((row) => row.map(progressionCsvCell).join(','))
    .join('\r\n');
}
