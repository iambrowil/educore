import ExcelJS from 'exceljs';

export interface ReportSheetPayload {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
}

export interface ReportFormatPayload {
  headerLine1?: string;
  headerLine2?: string;
  divisionLine?: string;
  schoolIdCode?: string;
  reportTitle?: string;
  signatory1Name?: string;
  signatory1Title?: string;
  signatory2Name?: string;
  signatory2Title?: string;
  footerNote?: string;
}

export interface ReportWorkbookRequest {
  filename: string;
  reportTitle: string;
  schoolName: string;
  brandDomain: string;
  periodLabel?: string;
  schoolYear?: string;
  reportFormat?: ReportFormatPayload;
  sheets: ReportSheetPayload[];
}

export class ReportValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const MAX_SHEETS = 10;
const MAX_COLUMNS = 30;
const MAX_ROWS_PER_SHEET = 5000;
// Total cells across all sheets. The old per-sheet limits allowed ~1.5M cells (1.6 GB RAM, 23 s event-loop block).
export const MAX_TOTAL_CELLS = 50_000;

export function sanitizeDownloadFilename(raw: string): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/\.xlsx$/i, '')
    .slice(0, 80);
  return `${base || 'educore-report'}.xlsx`;
}

function sanitizeSheetName(raw: string, fallbackIndex: number): string {
  const cleaned = raw
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31);
  return cleaned || `Sheet ${fallbackIndex + 1}`;
}

function neutralizeExcelCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  const str = String(value).slice(0, 2000);
  // Prevent Excel formula/DDE injection on untrusted strings.
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export async function buildReportWorkbookBuffer(
  payload: unknown,
): Promise<{ buffer: Buffer; filename: string }> {
  if (!payload || typeof payload !== 'object') {
    throw new ReportValidationError('Invalid report payload.');
  }

  const req = payload as Partial<ReportWorkbookRequest>;
  if (!Array.isArray(req.sheets) || req.sheets.length === 0) {
    throw new ReportValidationError('Provide at least one worksheet to export.');
  }
  if (req.sheets.length > MAX_SHEETS) {
    throw new ReportValidationError(`A maximum of ${MAX_SHEETS} worksheets is allowed per export.`);
  }

  // Validate shape and total size BEFORE any workbook memory is allocated.
  let totalCells = 0;
  for (let i = 0; i < req.sheets.length; i += 1) {
    const s = req.sheets[i];
    if (!s || !Array.isArray(s.headers) || !Array.isArray(s.rows)) {
      throw new ReportValidationError(`Worksheet #${i + 1} has invalid headers or rows.`);
    }
    if (s.rows.some((row) => !Array.isArray(row))) {
      throw new ReportValidationError(`Worksheet #${i + 1} has a row that is not a list of cells.`);
    }
    totalCells += (s.rows.length + 1) * s.headers.length;
    if (totalCells > MAX_TOTAL_CELLS) {
      throw new ReportValidationError(
        `Export is too large (limit ${MAX_TOTAL_CELLS.toLocaleString('en-US')} cells across all worksheets). Export fewer sections at a time.`,
        413,
      );
    }
  }

  const reportTitle = String(req.reportTitle ?? 'EduCore Report').slice(0, 140);
  const schoolName = String(req.schoolName ?? 'School').slice(0, 140);
  const brandDomain = String(req.brandDomain ?? 'educore.school').slice(0, 80);
  const periodLabel = req.periodLabel ? String(req.periodLabel).slice(0, 80) : '';
  const schoolYear = req.schoolYear ? String(req.schoolYear).slice(0, 80) : '';
  const fmt = req.reportFormat ?? {};

  const workbook = new ExcelJS.Workbook();
  workbook.creator = brandDomain;
  workbook.created = new Date();
  workbook.modified = new Date();

  const usedNames = new Set<string>();

  for (let i = 0; i < req.sheets.length; i += 1) {
    const rawSheet = req.sheets[i];
    if (!rawSheet || !Array.isArray(rawSheet.headers) || !Array.isArray(rawSheet.rows)) {
      throw new ReportValidationError(`Worksheet #${i + 1} has invalid headers or rows.`);
    }
    if (rawSheet.headers.length === 0 || rawSheet.headers.length > MAX_COLUMNS) {
      throw new ReportValidationError(
        `Worksheet #${i + 1} must have between 1 and ${MAX_COLUMNS} columns.`,
      );
    }
    if (rawSheet.rows.length > MAX_ROWS_PER_SHEET) {
      throw new ReportValidationError(
        `Worksheet #${i + 1} exceeds the ${MAX_ROWS_PER_SHEET} row export limit.`,
      );
    }

    let sheetName = sanitizeSheetName(String(rawSheet.name ?? `Sheet ${i + 1}`), i);
    let suffix = 2;
    while (usedNames.has(sheetName.toLowerCase())) {
      const base = sheetName.slice(0, 27);
      sheetName = `${base} ${suffix}`;
      suffix += 1;
    }
    usedNames.add(sheetName.toLowerCase());

    const ws = workbook.addWorksheet(sheetName, {
      views: [{ showGridLines: true }],
    });

    const colCount = rawSheet.headers.length;
    const addMergedBanner = (
      text: string,
      opts: { bold?: boolean; size?: number; color?: string; italic?: boolean } = {},
    ) => {
      if (!text.trim()) return;
      const row = ws.addRow([neutralizeExcelCell(text)]);
      if (colCount > 1) {
        ws.mergeCells(row.number, 1, row.number, colCount);
      }
      const cell = row.getCell(1);
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.font = {
        name: 'Calibri',
        size: opts.size ?? 10,
        bold: opts.bold ?? false,
        italic: opts.italic ?? false,
        color: { argb: opts.color ?? 'FF1E293B' },
      };
    };

    if (fmt.headerLine1) addMergedBanner(fmt.headerLine1, { size: 9, color: 'FF475569' });
    if (fmt.headerLine2) addMergedBanner(fmt.headerLine2, { size: 10, bold: true, color: 'FF1E293B' });
    if (fmt.divisionLine) addMergedBanner(fmt.divisionLine, { size: 9, color: 'FF475569' });
    addMergedBanner(
      fmt.schoolIdCode ? `${schoolName} (School ID: ${fmt.schoolIdCode})` : schoolName,
      { size: 12, bold: true, color: 'FF0F2540' },
    );
    addMergedBanner(reportTitle, { size: 11, bold: true, color: 'FF1E293B' });

    const metaParts = [schoolYear, periodLabel, brandDomain].filter(Boolean);
    if (metaParts.length > 0) {
      addMergedBanner(metaParts.join(' · '), { size: 9, italic: true, color: 'FF64748B' });
    }

    ws.addRow([]);

    const headerRow = ws.addRow(
      rawSheet.headers.map((h) => neutralizeExcelCell(String(h ?? '').slice(0, 120))),
    );
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0F2540' },
      };
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });

    rawSheet.rows.forEach((rawRow, rIdx) => {
      const normalized = rawSheet.headers.map((_h, cIdx) => neutralizeExcelCell(rawRow[cIdx]));
      const row = ws.addRow(normalized);
      row.eachCell({ includeEmpty: true }, (cell, cIdx) => {
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
        if (rIdx % 2 === 1) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF8FAFC' },
          };
        }
        cell.alignment = {
          vertical: 'middle',
          horizontal: typeof normalized[cIdx - 1] === 'number' ? 'right' : 'left',
          wrapText: true,
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    });

    // Auto-fit column widths conservatively.
    rawSheet.headers.forEach((h, cIdx) => {
      let maxLen = String(h ?? '').length;
      for (let rIdx = 0; rIdx < Math.min(rawSheet.rows.length, 200); rIdx += 1) {
        const val = rawSheet.rows[rIdx]?.[cIdx];
        maxLen = Math.max(maxLen, String(val ?? '').length);
      }
      ws.getColumn(cIdx + 1).width = Math.min(Math.max(maxLen + 4, 12), 42);
    });

    // Freeze table header row.
    ws.views = [{ state: 'frozen', ySplit: headerRow.number }];

    // Optional signatory footer.
    if (fmt.signatory1Title || fmt.signatory2Title) {
      ws.addRow([]);
      ws.addRow([]);
      const half = Math.max(1, Math.floor(colCount / 2));
      const sigNameRow = ws.addRow([]);
      const sigTitleRow = ws.addRow([]);

      const sig1Name = fmt.signatory1Name?.trim() || '__________________________';
      const sig1Title = fmt.signatory1Title?.trim() || 'Prepared by';
      sigNameRow.getCell(1).value = neutralizeExcelCell(sig1Name);
      sigNameRow.getCell(1).font = { name: 'Calibri', size: 10, bold: true };
      sigTitleRow.getCell(1).value = neutralizeExcelCell(sig1Title);
      sigTitleRow.getCell(1).font = { name: 'Calibri', size: 9, color: { argb: 'FF475569' } };

      if (colCount >= 2 && (fmt.signatory2Name || fmt.signatory2Title)) {
        const rightStart = half + 1;
        const sig2Name = fmt.signatory2Name?.trim() || '__________________________';
        const sig2Title = fmt.signatory2Title?.trim() || 'Approved by';
        sigNameRow.getCell(rightStart).value = neutralizeExcelCell(sig2Name);
        sigNameRow.getCell(rightStart).font = { name: 'Calibri', size: 10, bold: true };
        sigTitleRow.getCell(rightStart).value = neutralizeExcelCell(sig2Title);
        sigTitleRow.getCell(rightStart).font = {
          name: 'Calibri',
          size: 9,
          color: { argb: 'FF475569' },
        };
      }
    }

    if (fmt.footerNote) {
      ws.addRow([]);
      addMergedBanner(fmt.footerNote, { size: 8, italic: true, color: 'FF64748B' });
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    filename: sanitizeDownloadFilename(String(req.filename ?? 'educore-report')),
  };
}
