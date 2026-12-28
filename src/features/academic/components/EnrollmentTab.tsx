import { useMemo, useState, type FormEvent } from 'react';
import ExcelJS from 'exceljs';
import { studentSchema, extractFieldErrors } from '../academicSchemas';
import { createStudentEnrollment } from '../academicService';
import type { SectionEnrollmentRecord, SectionRecord, SchoolYearRecord, StudentRecord } from '../academicTypes';

type ImportRow = {
  rowNumber: number;
  student_number: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  suffix: string;
  deped_lrn: string;
  errors: string[];
};

interface EnrollmentTabProps {
  schoolId: string | null;
  canManage: boolean;
  canManageLrn: boolean;
  isLive: boolean;
  students: StudentRecord[];
  sections: SectionRecord[];
  schoolYears: SchoolYearRecord[];
  sectionEnrollments: SectionEnrollmentRecord[];
  onRefresh: () => Promise<void>;
}

const normalizeHeader = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
const textValue = (value: unknown) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && 'text' in value) return String(value.text ?? '').trim();
  if (typeof value === 'object' && 'result' in value) return String(value.result ?? '').trim();
  return String(value).trim();
};

export function EnrollmentTab({
  schoolId, canManage, canManageLrn, isLive, students, sections, schoolYears, sectionEnrollments, onRefresh,
}: EnrollmentTabProps) {
  const [studentNumber, setStudentNumber] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [suffix, setSuffix] = useState('');
  const [lrn, setLrn] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [formError, setFormError] = useState('');
  const [formNotice, setFormNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importError, setImportError] = useState('');
  const [importNotice, setImportNotice] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importSectionId, setImportSectionId] = useState('');

  const activeSections = useMemo(() => sections.filter((section) => section.status === 'active'), [sections]);
  const selectedSection = sections.find((section) => section.id === sectionId);
  const selectedImportSection = sections.find((section) => section.id === importSectionId);
  const selectedSectionEnrollmentCount = selectedSection
    ? sectionEnrollments.filter((enrollment) => enrollment.section_id === selectedSection.id
      && enrollment.school_year_id === selectedSection.school_year_id
      && enrollment.enrollment_status === 'active').length
    : 0;
  const singleEnrollmentWouldExceedCapacity = Boolean(selectedSection?.capacity != null
    && selectedSectionEnrollmentCount + 1 > selectedSection.capacity);
  const selectedImportSectionEnrollmentCount = selectedImportSection
    ? sectionEnrollments.filter((enrollment) => enrollment.section_id === selectedImportSection.id
      && enrollment.school_year_id === selectedImportSection.school_year_id
      && enrollment.enrollment_status === 'active').length
    : 0;

  const existingNumbers = useMemo(() => new Set(students.map((student) => student.student_number.trim().toLowerCase())), [students]);

  const saveOne = async (row: Omit<ImportRow, 'rowNumber' | 'errors'>, targetSectionId: string) => {
    if (!schoolId) return 'School context is missing.';
    const parsed = studentSchema.safeParse(row);
    if (!parsed.success) return Object.values(extractFieldErrors(parsed.error)).join(' ');
    if (existingNumbers.has(parsed.data.student_number.toLowerCase())) return `Student number "${parsed.data.student_number}" already exists.`;
    const result = await createStudentEnrollment(schoolId, parsed.data, targetSectionId || null);
    if (!result.ok) return result.error ?? 'Could not save student enrollment.';
    return null;
  };

  const handleSingleSave = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    setFormNotice('');
    const parsed = studentSchema.safeParse({
      student_number: studentNumber, first_name: firstName, middle_name: middleName,
      last_name: lastName, suffix, deped_lrn: canManageLrn ? lrn : '',
    });
    if (!parsed.success) {
      setFormError(Object.values(extractFieldErrors(parsed.error)).join(' '));
      return;
    }
    if (!isLive || !schoolId || !canManage) {
      setFormError('Connect an authorized school account to save enrollment records.');
      return;
    }
    if (existingNumbers.has(parsed.data.student_number.toLowerCase())) {
      setFormError('That internal student number already exists in this school.');
      return;
    }
    if (singleEnrollmentWouldExceedCapacity) {
      setFormError(`Section ${selectedSection?.name ?? ''} is at capacity. Choose another section or save the student record without a section placement.`);
      return;
    }
    setBusy(true);
    try {
      const result = await createStudentEnrollment(schoolId, parsed.data, selectedSection?.id ?? null);
      if (!result.ok) {
        setFormError(result.error ?? 'Could not save student enrollment.');
        return;
      }
      setFormNotice(selectedSection ? 'Student encoded and placed in the selected section.' : 'Student record encoded. Section placement can be completed later.');
      setStudentNumber(''); setFirstName(''); setMiddleName(''); setLastName(''); setSuffix(''); setLrn('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (file?: File) => {
    setImportRows([]); setImportError(''); setImportNotice('');
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setImportError('Upload an .xlsx workbook. Save Excel or Google Sheets files as .xlsx first.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImportError('Workbook exceeds the 10 MB limit.');
      return;
    }
    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer() as never);
      const sheet = workbook.worksheets[0];
      if (!sheet || sheet.rowCount < 2) {
        setImportError('The first worksheet must contain a header row and at least one student row.');
        return;
      }
      const headers = new Map<string, number>();
      sheet.getRow(1).eachCell((cell, column) => headers.set(normalizeHeader(textValue(cell.value)), column));
      const aliases: Record<string, string[]> = {
        student_number: ['studentnumber', 'studentno', 'schoolid', 'idnumber'],
        first_name: ['firstname', 'givenname'],
        middle_name: ['middlename', 'middle'],
        last_name: ['lastname', 'surname', 'familyname'],
        suffix: ['suffix'],
        deped_lrn: ['depedlrn', 'lrn'],
      };
      const columns: Record<string, number> = {};
      for (const [field, keys] of Object.entries(aliases)) {
        const found = [...headers.entries()].find(([header]) => keys.includes(header));
        if (found) columns[field] = found[1];
      }
      const required = ['student_number', 'first_name', 'last_name'];
      const missing = required.filter((field) => !columns[field]);
      if (missing.length) {
        setImportError(`Missing required column(s): ${missing.join(', ')}. Required headers: student_number, first_name, last_name.`);
        return;
      }
      const seen = new Set<string>();
      const rows: ImportRow[] = [];
      sheet.eachRow((sheetRow, rowNumber) => {
        if (rowNumber === 1) return;
        const row = {
          rowNumber,
          student_number: textValue(sheetRow.getCell(columns.student_number).value),
          first_name: textValue(sheetRow.getCell(columns.first_name).value),
          middle_name: columns.middle_name ? textValue(sheetRow.getCell(columns.middle_name).value) : '',
          last_name: textValue(sheetRow.getCell(columns.last_name).value),
          suffix: columns.suffix ? textValue(sheetRow.getCell(columns.suffix).value) : '',
          deped_lrn: canManageLrn && columns.deped_lrn ? textValue(sheetRow.getCell(columns.deped_lrn).value) : '',
          errors: [] as string[],
        };
        if (!row.student_number && !row.first_name && !row.last_name) return;
        const parsed = studentSchema.safeParse(row);
        if (!parsed.success) row.errors.push(Object.values(extractFieldErrors(parsed.error)).join(' '));
        const key = row.student_number.toLowerCase();
        if (key && existingNumbers.has(key)) row.errors.push('Student number already exists in this school.');
        if (key && seen.has(key)) row.errors.push('Duplicate student number in this workbook.');
        if (key) seen.add(key);
        rows.push(row);
      });
      if (!rows.length) {
        setImportError('No student data rows were found.');
        return;
      }
      setImportFileName(file.name);
      setImportRows(rows);
    } catch {
      setImportError('Could not read this workbook. Check that it is a valid, unprotected .xlsx file.');
    }
  };

  const validCount = importRows.filter((row) => row.errors.length === 0).length;
  const invalidCount = importRows.length - validCount;
  const projectedSectionCount = selectedImportSection ? selectedImportSectionEnrollmentCount + validCount : 0;
  const exceedsSectionCapacity = Boolean(selectedImportSection?.capacity != null
    && projectedSectionCount > selectedImportSection.capacity);

  const downloadImportIssues = () => {
    const rows = importRows.filter((row) => row.errors.length > 0);
    if (!rows.length) return;
    const cell = (value: unknown) => {
      const text = String(value ?? '');
      const safe = /^[=+@]/.test(text) || text.startsWith('-') || text.startsWith('\t') || text.startsWith('\r') ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = [
      ['Excel row', 'Student number', 'First name', 'Middle name', 'Last name', 'Suffix', 'Validation issue'],
      ...rows.map((row) => [row.rowNumber, row.student_number, row.first_name, row.middle_name, row.last_name, row.suffix, row.errors.join(' ')]),
    ].map((row) => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `educore-enrollment-issues-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (!isLive || !schoolId || !canManage || !importRows.length) return;
    setImportBusy(true); setImportError(''); setImportNotice('');
    let saved = 0;
    const remainingRows: ImportRow[] = [];
    const issues: string[] = [];
    try {
      for (const row of importRows) {
        if (row.errors.length) {
          remainingRows.push(row);
          continue;
        }
        const error = await saveOne(row, importSectionId);
        if (error) {
          remainingRows.push({ ...row, errors: [error] });
          if (issues.length < 8) issues.push(`Row ${row.rowNumber}: ${error}`);
        } else {
          saved += 1;
          existingNumbers.add(row.student_number.toLowerCase());
        }
      }
      await onRefresh();
      setImportRows(remainingRows);
      setImportNotice(`Import finished: ${saved} student record(s) saved; ${remainingRows.length} row(s) remain for correction or review.${importSectionId && selectedImportSection ? ` Placement target: ${selectedImportSection.name}.` : ''}`);
      setImportError(issues.join(' '));
      if (remainingRows.length === 0) setImportFileName('');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">School operations · Enrollment</p>
            <h2 className="mt-1 text-xl font-semibold text-ink">Encode a new student</h2>
            <p className="mt-1 max-w-2xl text-sm text-ink-secondary">Create the school's permanent student record, then optionally place the learner in a homeroom section for the selected school year.</p>
          </div>
          <span className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-secondary">{students.length} student records</span>
        </div>
        <form onSubmit={handleSingleSave} className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="text-xs font-medium text-ink">Internal student number
            <input required maxLength={40} value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} placeholder="e.g. 2026-0001" disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
          </label>
          <label className="text-xs font-medium text-ink">First name
            <input required maxLength={80} value={firstName} onChange={(e) => setFirstName(e.target.value)} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
          </label>
          <label className="text-xs font-medium text-ink">Middle name
            <input maxLength={80} value={middleName} onChange={(e) => setMiddleName(e.target.value)} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
          </label>
          <label className="text-xs font-medium text-ink">Last name
            <input required maxLength={80} value={lastName} onChange={(e) => setLastName(e.target.value)} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
          </label>
          <label className="text-xs font-medium text-ink">Suffix
            <input maxLength={20} value={suffix} onChange={(e) => setSuffix(e.target.value)} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
          </label>
          {canManageLrn && <label className="text-xs font-medium text-ink">DepEd LRN (optional, 12 digits)
            <input inputMode="numeric" maxLength={12} value={lrn} onChange={(e) => setLrn(e.target.value.replace(/\D/g, ''))} disabled={busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm font-normal" />
          </label>}
          <label className="text-xs font-medium text-ink md:col-span-2">Homeroom section (optional)
            <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
              <option value="">Create record only — assign section later</option>
              {activeSections.map((section) => {
                const year = schoolYears.find((item) => item.id === section.school_year_id);
                return <option key={section.id} value={section.id}>{year?.label ?? 'School year'} · {section.name}</option>;
              })}
            </select>
          </label>
          {selectedSection && <p className={`text-xs md:col-span-2 ${singleEnrollmentWouldExceedCapacity ? 'text-blocked' : 'text-ink-muted'}`}>
            {selectedSection.name}: {selectedSectionEnrollmentCount} active learner(s){selectedSection.capacity == null ? ' · no capacity limit configured' : ` · ${Math.max(0, selectedSection.capacity - selectedSectionEnrollmentCount)} place(s) remaining`}
            {singleEnrollmentWouldExceedCapacity ? ' · At capacity. Choose another section or save without placement.' : ''}
          </p>}
          {formError && <p role="alert" className="text-sm text-blocked md:col-span-2">{formError}</p>}
          {formNotice && <p role="status" className="text-sm text-verified md:col-span-2">{formNotice}</p>}
          <div className="md:col-span-2"><button type="submit" disabled={!isLive || !canManage || busy || singleEnrollmentWouldExceedCapacity} className="min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save student enrollment'}</button></div>
        </form>
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Bulk enrollment from Excel</h2>
        <p className="mt-1 text-sm text-ink-secondary">Upload an .xlsx roster to validate student numbers and names before saving. No rows are written until you review the preview and start the import.</p>
        <div className="mt-4 rounded-lg bg-surface-muted p-4 text-xs leading-relaxed text-ink-secondary">
          <strong>Required columns:</strong> student_number, first_name, last_name. Optional: middle_name, suffix, deped_lrn. The LRN column is read only when your role has LRN management permission.
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <label className="text-xs font-medium text-ink">Excel workbook (.xlsx)
            <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={!canManage || importBusy} onChange={(e) => void handleFile(e.target.files?.[0])} className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface p-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-ink">Place imported students in section (optional)
            <select value={importSectionId} onChange={(e) => setImportSectionId(e.target.value)} disabled={!canManage || importBusy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
              <option value="">Do not assign a section yet</option>
              {activeSections.map((section) => <option key={section.id} value={section.id}>{schoolYears.find((year) => year.id === section.school_year_id)?.label ?? 'School year'} · {section.name}</option>)}
            </select>
          </label>
        </div>
        {importError && <p role="alert" className="mt-3 text-sm text-blocked">{importError}</p>}
        {importNotice && <p role="status" className="mt-3 text-sm text-verified">{importNotice}</p>}
        {importRows.length > 0 && importNotice && <p className="mt-2 text-xs text-ink-secondary">The rows still shown below were not saved. Use the issue report to locate them in Excel, correct the source workbook, and upload it again. You can also clear this preview when finished.</p>}
        {importRows.length > 0 && <>
          {selectedImportSection && <div className={`mt-3 rounded-lg border p-3 text-xs ${exceedsSectionCapacity ? 'border-blocked/40 bg-blocked/5 text-blocked' : 'border-line bg-surface-muted text-ink-secondary'}`}>
            <strong>Section capacity check:</strong> {selectedImportSection.name} currently has {selectedImportSectionEnrollmentCount} active learner(s); this import would bring it to {projectedSectionCount}{selectedImportSection.capacity == null ? ' (no capacity limit configured).' : ` of ${selectedImportSection.capacity} places.`}
            {exceedsSectionCapacity && <span className="mt-1 block">This batch exceeds the configured capacity. Select another section, increase its capacity, or import without section placement. The database will also enforce capacity when saving.</span>}
          </div>}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink">{importFileName} · {importRows.length} rows · {validCount} valid · {invalidCount} need attention</p>
            {invalidCount > 0 && <button type="button" onClick={downloadImportIssues} disabled={importBusy} className="min-h-[36px] rounded-md border border-line px-3 text-xs">Download issue report</button>}
            <button type="button" onClick={() => { setImportRows([]); setImportFileName(''); }} disabled={importBusy} className="min-h-[36px] rounded-md border border-line px-3 text-xs">Clear preview</button>
          </div>
          <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-line">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="sticky top-0 bg-surface-muted text-ink-muted"><tr><th className="p-3">Excel row</th><th className="p-3">Student number</th><th className="p-3">Name</th><th className="p-3">Validation</th></tr></thead>
              <tbody className="divide-y divide-line">{importRows.map((row) => <tr key={row.rowNumber}><td className="p-3 tabular-nums">{row.rowNumber}</td><td className="p-3 font-mono">{row.student_number || '—'}</td><td className="p-3">{row.last_name}, {row.first_name} {row.middle_name}</td><td className="p-3">{row.errors.length ? <span className="text-blocked">{row.errors.join(' ')}</span> : <span className="text-verified">Ready</span>}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">Invalid and duplicate rows are skipped. Each student record and its optional section placement are saved atomically. Successful rows stay saved if another row fails. To correct remaining rows, download the issue report, fix those rows in the original workbook, then upload the corrected .xlsx; the preview is for reference and does not edit the workbook.</p>
            <button type="button" onClick={() => void handleImport()} disabled={!isLive || !canManage || importBusy || validCount === 0 || exceedsSectionCapacity} className="min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">{importBusy ? 'Importing…' : `Import ${validCount} valid row(s)`}</button>
          </div>
        </>}
      </section>
    </div>
  );
}
