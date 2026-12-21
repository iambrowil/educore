import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';

export const MAX_TEMPLATE_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const MAX_ZIP_ENTRIES = 500;
// Zip-bomb guard. A 5 MB upload that expanded to 38 MB pushed the server from 105 MB to 766 MB RAM,
// so the old 50 MB cap was too generous for a small instance. Real class-record templates are far smaller.
const MAX_UNCOMPRESSED_BYTES = 15 * 1024 * 1024;
const MAX_SCAN_ROWS = 100;
const MAX_SCAN_COLS = 60;
const MAX_HEADER_CANDIDATES = 5;
const MAX_FORMULA_SAMPLES_PER_SHEET = 40;
const MAX_TEXT_LENGTH = 80;

export interface HeaderCandidateRow {
  row_number: number;
  cells: Array<{ col: string; value: string }>;
}

export interface FormulaSample {
  cell_ref: string;
  formula: string;
}

export interface InspectedSheet {
  sheet_index: number;
  sheet_name: string;
  visibility: 'visible' | 'hidden' | 'veryHidden';
  row_count: number;
  column_count: number;
  merged_cell_count: number;
  formula_cell_count: number;
  header_candidates: HeaderCandidateRow[];
  formula_samples: FormulaSample[];
}

export interface TemplateFinding {
  severity: 'info' | 'warning' | 'blocker';
  code: string;
  message: string;
  sheet_name?: string;
  cell_ref?: string;
}

export interface TemplateInspectionReport {
  original_filename: string;
  sanitized_filename: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  inspection_status: 'inspected' | 'rejected';
  macro_detected: boolean;
  external_links_detected: boolean;
  sheet_count: number;
  formula_count: number;
  warning_count: number;
  sheets: InspectedSheet[];
  findings: TemplateFinding[];
}

export class TemplateValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'TemplateValidationError';
    this.statusCode = statusCode;
  }
}

interface ZipScanSummary {
  entryCount: number;
  totalUncompressedBytes: number;
  hasWorkbookXml: boolean;
  hasMacros: boolean;
  hasExternalLinks: boolean;
  macroEntries: string[];
  externalLinkEntries: string[];
}

function stripControlChars(input: string): string {
  return input.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? 'template.xlsx';
  const cleaned = stripControlChars(base)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '');

  const limited = cleaned.slice(0, 140) || 'template.xlsx';
  return limited.toLowerCase().endsWith('.xlsx') ? limited : `${limited}.xlsx`;
}

function colIndexToLetter(colIndex: number): string {
  let num = colIndex;
  let letters = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters || 'A';
}

/**
 * Reads ZIP End-of-Central-Directory & Central Directory headers directly from the Buffer
 * without decompressing entries. Enforces zip-bomb limits and detects VBA macros/external links
 * before ExcelJS parses the workbook.
 */
function scanZipCentralDirectory(buffer: Buffer): ZipScanSummary {
  // End of Central Directory signature: 0x06054b50
  const minEocdOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minEocdOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new TemplateValidationError(
      'File is not a valid .xlsx archive (missing ZIP directory header).',
      422,
    );
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new TemplateValidationError(
      `Workbook contains too many internal entries (${totalEntries}; limit ${MAX_ZIP_ENTRIES}).`,
      422,
    );
  }

  if (cdOffset + cdSize > buffer.length) {
    throw new TemplateValidationError('Corrupted .xlsx ZIP central directory.', 422);
  }

  let offset = cdOffset;
  let entryCount = 0;
  let totalUncompressedBytes = 0;
  let hasWorkbookXml = false;
  const macroEntries: string[] = [];
  const externalLinkEntries: string[] = [];

  for (let i = 0; i < totalEntries; i += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new TemplateValidationError('Malformed entry inside .xlsx archive.', 422);
    }

    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);

    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buffer.length) {
      throw new TemplateValidationError('Truncated filename entry inside .xlsx archive.', 422);
    }

    const entryName = buffer.toString('utf8', nameStart, nameEnd);
    const lower = entryName.toLowerCase();

    entryCount += 1;
    totalUncompressedBytes += uncompressedSize;

    if (totalUncompressedBytes > MAX_UNCOMPRESSED_BYTES) {
      throw new TemplateValidationError(
        'Workbook exceeds the 15 MB safe uncompressed inspection limit (possible zip bomb).',
        422,
      );
    }

    if (lower === 'xl/workbook.xml') {
      hasWorkbookXml = true;
    }

    if (
      lower.includes('vbaproject.bin') ||
      lower.startsWith('xl/macrosheets/') ||
      lower.startsWith('xl/dialogsheets/') ||
      lower.startsWith('xl/activex/')
    ) {
      macroEntries.push(entryName);
    }

    if (lower.startsWith('xl/externallinks/')) {
      externalLinkEntries.push(entryName);
    }

    offset = nameEnd + extraLen + commentLen;
  }

  return {
    entryCount,
    totalUncompressedBytes,
    hasWorkbookXml,
    hasMacros: macroEntries.length > 0,
    hasExternalLinks: externalLinkEntries.length > 0,
    macroEntries,
    externalLinkEntries,
  };
}

function readCellPlainText(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return stripControlChars(val).slice(0, MAX_TEXT_LENGTH);
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return stripControlChars(val.richText.map((part) => part.text ?? '').join('')).slice(
        0,
        MAX_TEXT_LENGTH,
      );
    }
    if ('text' in val && typeof val.text === 'string') {
      return stripControlChars(val.text).slice(0, MAX_TEXT_LENGTH);
    }
    if ('formula' in val || 'sharedFormula' in val) {
      // Never return cached computed results as executable logic; mark structural presence only.
      return '[formula]';
    }
  }
  return '';
}

function readCellFormulaText(cell: ExcelJS.Cell): string | null {
  const val = cell.value;
  if (!val || typeof val !== 'object') return null;
  if ('formula' in val && typeof val.formula === 'string' && val.formula.trim()) {
    return stripControlChars(val.formula).slice(0, 240);
  }
  if ('sharedFormula' in val && typeof val.sharedFormula === 'string' && val.sharedFormula.trim()) {
    return `SHARED(${stripControlChars(val.sharedFormula).slice(0, 40)})`;
  }
  return null;
}

/**
 * Removes <dataValidations> blocks from every worksheet before ExcelJS parses the file.
 *
 * Why: ExcelJS expands every data-validation range into per-cell objects, so load time and memory grow
 * with the total number of validated cells. DepEd class-record templates carry thousands of stray rules
 * left by years of copy-paste, including whole-column ones (e.g. sqref="AC1:BE1048576"). The 2024-25 TLE
 * record has 264,027 ranges covering ~50 million cells: ExcelJS spun for 100+ s at ~2 GB RAM and never
 * finished. With validations removed it loads in 0.3 s. Inspection never reads validations, so
 * dropping them loses nothing the inspector reports. The uploaded original is not modified.
 */
export async function stripDataValidations(
  buffer: Buffer,
): Promise<{ buffer: Buffer; removedCount: number }> {
  const zip = await JSZip.loadAsync(buffer);
  let removedCount = 0;

  const sheetPaths = Object.keys(zip.files).filter((name) =>
    /^xl\/worksheets\/[^/]+\.xml$/i.test(name),
  );

  for (const path of sheetPaths) {
    const xml = await zip.file(path)!.async('string');
    if (!xml.includes('<dataValidations')) continue;

    removedCount += (xml.match(/<dataValidation\s/g) ?? []).length;
    zip.file(path, xml.replace(/<dataValidations\b[\s\S]*?<\/dataValidations>/g, ''));
  }

  if (removedCount === 0) return { buffer, removedCount: 0 };

  const rebuilt = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { buffer: rebuilt, removedCount };
}

export async function inspectXlsxBuffer(
  buffer: Buffer,
  rawFilename: string,
): Promise<TemplateInspectionReport> {
  if (!buffer || buffer.length === 0) {
    throw new TemplateValidationError('Uploaded file is empty.', 400);
  }
  if (buffer.length > MAX_TEMPLATE_BYTES) {
    throw new TemplateValidationError('File exceeds the 10 MB upload limit.', 413);
  }

  const lowerName = rawFilename.toLowerCase();
  if (
    lowerName.endsWith('.xlsm') ||
    lowerName.endsWith('.xlsb') ||
    lowerName.endsWith('.xls') ||
    !lowerName.endsWith('.xlsx')
  ) {
    throw new TemplateValidationError(
      'Only macro-free .xlsx Excel workbooks are accepted. Legacy .xls, .xlsm, and .xlsb files are blocked.',
      415,
    );
  }

  // Verify ZIP magic bytes: PK\x03\x04
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new TemplateValidationError(
      'File signature does not match a valid .xlsx workbook.',
      422,
    );
  }

  const sanitized = sanitizeFilename(rawFilename);
  const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
  const zipScan = scanZipCentralDirectory(buffer);

  if (!zipScan.hasWorkbookXml) {
    throw new TemplateValidationError(
      'Archive does not contain xl/workbook.xml. Please upload a valid .xlsx spreadsheet.',
      422,
    );
  }

  const findings: TemplateFinding[] = [];

  if (zipScan.hasMacros) {
    findings.push({
      severity: 'blocker',
      code: 'MACRO_DETECTED',
      message: `Embedded macro or ActiveX content detected (${zipScan.macroEntries.slice(0, 3).join(', ')}). Workbooks with macros are rejected and never parsed or executed.`,
    });

    return {
      original_filename: stripControlChars(rawFilename).slice(0, 180) || sanitized,
      sanitized_filename: sanitized,
      mime_type: ALLOWED_XLSX_MIME,
      file_size_bytes: buffer.length,
      sha256_checksum: checksum,
      inspection_status: 'rejected',
      macro_detected: true,
      external_links_detected: zipScan.hasExternalLinks,
      sheet_count: 0,
      formula_count: 0,
      warning_count: findings.length,
      sheets: [],
      findings,
    };
  }

  if (zipScan.hasExternalLinks) {
    findings.push({
      severity: 'warning',
      code: 'EXTERNAL_LINKS',
      message:
        'External workbook link references were detected. EduCore ignores external links and never fetches linked files.',
    });
  }

  const workbook = new ExcelJS.Workbook();
  try {
    const { buffer: parseable, removedCount } = await stripDataValidations(buffer);
    if (removedCount > 0) {
      findings.push({
        severity: 'info',
        code: 'DATA_VALIDATIONS_IGNORED',
        message: `${removedCount} data-validation rule(s) (dropdown/entry restrictions) were skipped during inspection. Your uploaded file is not changed.`,
      });
    }
    await workbook.xlsx.load(parseable as unknown as ArrayBuffer);
  } catch {
    throw new TemplateValidationError(
      'ExcelJS could not read this .xlsx workbook structure. Confirm the file is not password-protected or corrupted.',
      422,
    );
  }

  const sheets: InspectedSheet[] = [];
  let totalFormulas = 0;

  workbook.worksheets.forEach((worksheet, sheetIndex) => {
    const sheetName = stripControlChars(worksheet.name || `Sheet ${sheetIndex + 1}`).slice(0, 120);
    const visibilityRaw = worksheet.state;
    const visibility: 'visible' | 'hidden' | 'veryHidden' =
      visibilityRaw === 'hidden' || visibilityRaw === 'veryHidden' ? visibilityRaw : 'visible';

    const merges = Array.isArray(worksheet.model?.merges) ? worksheet.model.merges : [];
    const mergedCellCount = merges.length;

    let formulaCellCount = 0;
    const formulaSamples: FormulaSample[] = [];
    const headerCandidates: HeaderCandidateRow[] = [];

    const scanRowLimit = Math.min(worksheet.rowCount, MAX_SCAN_ROWS);
    const scanColLimit = Math.min(worksheet.columnCount, MAX_SCAN_COLS);

    for (let r = 1; r <= scanRowLimit; r += 1) {
      const row = worksheet.getRow(r);
      const nonEmptyCells: Array<{ col: string; value: string }> = [];

      for (let c = 1; c <= scanColLimit; c += 1) {
        const cell = row.getCell(c);
        const formulaText = readCellFormulaText(cell);
        if (formulaText !== null) {
          formulaCellCount += 1;
          totalFormulas += 1;
          if (formulaSamples.length < MAX_FORMULA_SAMPLES_PER_SHEET) {
            formulaSamples.push({
              cell_ref: `${colIndexToLetter(c)}${r}`,
              formula: formulaText,
            });
          }
        }

        if (r <= 25 && headerCandidates.length < MAX_HEADER_CANDIDATES) {
          const text = readCellPlainText(cell);
          if (text && text !== '[formula]') {
            nonEmptyCells.push({ col: colIndexToLetter(c), value: text });
          }
        }
      }

      if (
        r <= 25 &&
        headerCandidates.length < MAX_HEADER_CANDIDATES &&
        nonEmptyCells.length >= 3
      ) {
        headerCandidates.push({
          row_number: r,
          cells: nonEmptyCells.slice(0, 12),
        });
      }
    }

    if (visibility !== 'visible') {
      findings.push({
        severity: 'warning',
        code: visibility === 'veryHidden' ? 'VERY_HIDDEN_SHEET' : 'HIDDEN_SHEET',
        sheet_name: sheetName,
        message: `Worksheet "${sheetName}" is marked ${visibility}. Review whether hidden lookup or transmutation tables are inside.`,
      });
    }

    if (worksheet.rowCount === 0 || worksheet.columnCount === 0) {
      findings.push({
        severity: 'info',
        code: 'EMPTY_SHEET',
        sheet_name: sheetName,
        message: `Worksheet "${sheetName}" appears empty.`,
      });
    }

    if (mergedCellCount >= 10) {
      findings.push({
        severity: 'warning',
        code: 'COMPLEX_MERGED_HEADERS',
        sheet_name: sheetName,
        message: `Worksheet "${sheetName}" contains ${mergedCellCount} merged cell ranges, which will require manual review during Phase 4 header mapping.`,
      });
    }

    sheets.push({
      sheet_index: sheetIndex,
      sheet_name: sheetName,
      visibility,
      row_count: worksheet.rowCount,
      column_count: worksheet.columnCount,
      merged_cell_count: mergedCellCount,
      formula_cell_count: formulaCellCount,
      header_candidates: headerCandidates,
      formula_samples: formulaSamples,
    });
  });

  if (totalFormulas > 0) {
    findings.push({
      severity: 'info',
      code: 'FORMULAS_RECORDED_READONLY',
      message: `${totalFormulas} formula cell(s) captured strictly as plain text for review. No formulas were executed.`,
    });
  }

  return {
    original_filename: stripControlChars(rawFilename).slice(0, 180) || sanitized,
    sanitized_filename: sanitized,
    mime_type: ALLOWED_XLSX_MIME,
    file_size_bytes: buffer.length,
    sha256_checksum: checksum,
    inspection_status: 'inspected',
    macro_detected: false,
    external_links_detected: zipScan.hasExternalLinks,
    sheet_count: sheets.length,
    formula_count: totalFormulas,
    warning_count: findings.filter((f) => f.severity !== 'info').length,
    sheets,
    findings,
  };
}
