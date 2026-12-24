import { useMemo, useState, type FormEvent } from 'react';
import ExcelJS from 'exceljs';
import { studentSchema, extractFieldErrors } from '../academicSchemas';
import { createSectionEnrollment, createStudent } from '../academicService';
import type { SectionRecord, SectionEnrollmentRecord, SchoolYearRecord, StudentRecord } from '../academicTypes';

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

  const existingNumbers = useMemo(() => new Set(students.map((student) => student.student_number.trim().toLowerCase())), [students]);

  const saveOne = async (row: Omit<ImportRow, 'rowNumber' | 'errors'>, targetSectionId: string, sectionCounts: Map<string, number>) => {
    if (!schoolId) return 'School context is missing.';
    const parsed = studentSchema.safeParse(row);
    if (!parsed.success) return Object.values(extractFieldErrors(parsed.error)).join(' ');
    if (existingNumbers.has(parsed.data.student_number.toLowerCase())) return `Student number "${parsed.data.student_number}" already exists.`;
    const created = await createStudent(schoolId, parsed.data, canManageLrn);
    if (!created.ok) return created.error ?? 'Could not create student record.';
    if (targetSectionId) {
      const target = sections.find((section) => section.id === targetSectionId);
      if (!target) return 'Student record saved, but the selected section is unavailable.';
      const currentEnrollment = sectionEnrollments.find((item) => item.student_id === created.data?.id && item.school_year_id === target.school_year_id && item.enrollment_status === 'active');
      if (currentEnrollment) return 'Student record saved, but this learner already has an active homeroom placement for that school year.';
      const activeCount = sectionCounts.get(target.id) ?? 0;
      if (target.capacity !== null && activeCount >= target.capacity) return 'Student record saved, but the selected section has reached its capacity.';
      const assigned = await createSectionEnrollment(schoolId, {
        student_id: created.data?.id ?? '',
        school_year_id: target.school_year_id,
        section_id: target.id,
      });
      if (!assigned.ok) return `Student record saved, but section placement failed: ${assigned.error ?? 'unknown error'}`;
      sectionCounts.set(target.id, activeCount + 1);
    }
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
    setBusy(true);
    try {
      const created = await createStudent(schoolId, parsed.data, canManageLrn);
      if (!created.ok) {
        setFormError(created.error ?? 'Could not save student.');
        if (created.error?.startsWith('Student saved,')) await onRefresh();
        return;
      }
      if (selectedSection) {
        const activeCount = sectionEnrollments.filter((item) => item.section_id === selectedSection.id && item.enrollment_status === 'active').length;
        if (selectedSection.capacity !== null && activeCount >= selectedSection.capacity) {
          setFormError('Student record saved, but the selected section has reached its capacity.');
          await onRefresh();
          return;
        }
        const placed = await createSectionEnrollment(schoolId, {
          student_id: created.data?.id ?? '',
          school_year_id: selectedSection.school_year_id,
          section_id: selectedSection.id,
        });
        if (!placed.ok) {
          setFormError(`Student record was saved, but section placement failed: ${placed.error ?? 'unknown error'}`);
          await onRefresh();
          return;
        }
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

  const handleImport = async () => {
    if (!isLive || !schoolId || !canManage || !importRows.length) return;
    setImportBusy(true); setImportError(''); setImportNotice('');
    let saved = 0;
    let failed = 0;
    const issues: string[] = [];
    try {
      const sectionCounts = new Map(sections.map((section) => [section.id, sectionEnrollments.filter((item) => item.section_id === section.id && item.enrollment_status === 'active').length]));
      for (const row of importRows) {
        if (row.errors.length) { failed += 1; continue; }
        const error = await saveOne(row, importSectionId, sectionCounts);
        if (error) {
          failed += 1;
          if (issues.length < 8) issues.push(`Row ${row.rowNumber}: ${error}`);
        } else {
          saved += 1;
          existingNumbers.add(row.student_number.toLowerCase());
        }
      }
      await onRefresh();
      setImportNotice(`Import finished: ${saved} student record(s) saved; ${failed} row(s) skipped or failed.${importSectionId && selectedImportSection ? ` Placement target: ${selectedImportSection.name}.` : ''}`);
      if (issues.length) setImportError(issues.join(' '));
      setImportRows([]);
      setImportFileName('');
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
          {formError && <p role="alert" className="text-sm text-blocked md:col-span-2">{formError}</p>}
          {formNotice && <p role="status" className="text-sm text-verified md:col-span-2">{formNotice}</p>}
          <div className="md:col-span-2"><button type="submit" disabled={!isLive || !canManage || busy} className="min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save student enrollment'}</button></div>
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
        {importRows.length > 0 && <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink">{importFileName} · {importRows.length} rows · {validCount} valid · {invalidCount} need attention</p>
            <button type="button" onClick={() => { setImportRows([]); setImportFileName(''); }} disabled={importBusy} className="min-h-[36px] rounded-md border border-line px-3 text-xs">Clear preview</button>
          </div>
          <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-line">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="sticky top-0 bg-surface-muted text-ink-muted"><tr><th className="p-3">Excel row</th><th className="p-3">Student number</th><th className="p-3">Name</th><th className="p-3">Validation</th></tr></thead>
              <tbody className="divide-y divide-line">{importRows.map((row) => <tr key={row.rowNumber}><td className="p-3 tabular-nums">{row.rowNumber}</td><td className="p-3 font-mono">{row.student_number || '—'}</td><td className="p-3">{row.last_name}, {row.first_name} {row.middle_name}</td><td className="p-3">{row.errors.length ? <span className="text-blocked">{row.errors.join(' ')}</span> : <span className="text-verified">Ready</span>}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">Invalid and duplicate rows are skipped. Valid rows are saved sequentially; if a network or database error occurs, earlier successful rows remain saved.</p>
            <button type="button" onClick={() => void handleImport()} disabled={!isLive || !canManage || importBusy || validCount === 0} className="min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">{importBusy ? 'Importing…' : `Import ${validCount} valid row(s)`}</button>
          </div>
        </>}
      </section>
    </div>
  );
}
