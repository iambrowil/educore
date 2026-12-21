import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { inspectXlsxBuffer, stripDataValidations } from '../server/templateInspector';

/**
 * Builds a small, valid class-record-like workbook, then injects the kind of data validations found in
 * real DepEd templates, including a whole-column rule (A1:C1048576, ~3M cells). Raw ExcelJS needs seconds
 * and hundreds of MB to expand that; the real TLE template has ~50M such cells and never finishes.
 */
async function buildWorkbookWithStrayValidations(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('INPUT DATA');
  ws.addRow(['LRN', 'Learner Name', 'Sex']);
  ws.addRow(['100000000001', 'DELA CRUZ, JUAN', 'M']);
  ws.addRow(['100000000002', 'SANTOS, MARIA', 'F']);
  ws.getCell('D2').value = { formula: 'SUM(1,2)', result: 3 };
  const clean = Buffer.from(await wb.xlsx.writeBuffer());

  const zip = await JSZip.loadAsync(clean);
  const sheetPath = 'xl/worksheets/sheet1.xml';
  const xml = await zip.file(sheetPath)!.async('string');
  const validations =
    '<dataValidations count="2">' +
    '<dataValidation type="list" allowBlank="1" sqref="A1:C1048576 WWI983052:WWI983152 JW12:JW112"><formula1>"M,F"</formula1></dataValidation>' +
    '<dataValidation type="whole" allowBlank="1" sqref="C2:C3"><formula1>0</formula1><formula2>100</formula2></dataValidation>' +
    '</dataValidations>';
  zip.file(sheetPath, xml.replace('</sheetData>', `</sheetData>${validations}`));
  return Buffer.from(await zip.generateAsync({ type: 'nodebuffer' }));
}

describe('stripDataValidations', () => {
  it('removes every validation block and reports how many rules were dropped', async () => {
    const input = await buildWorkbookWithStrayValidations();
    const { buffer, removedCount } = await stripDataValidations(input);

    expect(removedCount).toBe(2);
    const xml = await (await JSZip.loadAsync(buffer)).file('xl/worksheets/sheet1.xml')!.async('string');
    expect(xml).not.toContain('dataValidation');
    expect(xml).toContain('<sheetData>'); // real content is untouched
  });

  it('returns the original buffer untouched when there are no validations', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('A').addRow(['x']);
    const input = Buffer.from(await wb.xlsx.writeBuffer());

    const { buffer, removedCount } = await stripDataValidations(input);
    expect(removedCount).toBe(0);
    expect(buffer).toBe(input);
  });
});

describe('inspectXlsxBuffer with stray DepEd-style validations', () => {
  it('inspects normally, keeps real cell data, and reports the skipped rules', async () => {
    const input = await buildWorkbookWithStrayValidations();
    const started = Date.now();
    const report = await inspectXlsxBuffer(input, 'class-record.xlsx');
    const elapsedMs = Date.now() - started;

    // Fast path. Without the fix this fixture alone takes seconds (the real templates never finish).
    expect(elapsedMs).toBeLessThan(1500);
    expect(report.inspection_status).toBe('inspected');
    expect(report.sheet_count).toBe(1);
    expect(report.sheets[0].row_count).toBeLessThan(100);
    expect(report.sheets[0].column_count).toBeLessThan(100);
    expect(report.formula_count).toBe(1);
    expect(report.sheets[0].header_candidates[0].cells.map((c) => c.value)).toContain('Learner Name');
    expect(report.findings.some((f) => f.code === 'DATA_VALIDATIONS_IGNORED')).toBe(true);
  });
});
