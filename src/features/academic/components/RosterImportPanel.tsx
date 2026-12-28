import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { MAX_ROSTER_ROWS, parseRosterText, rosterPersonKey, type ParsedRosterRow, type RosterNameFormat } from '../rosterParser';
import { extractRosterPdfText, MAX_ROSTER_PDF_BYTES, sha256Hex } from '../rosterPdf';
import {
  fetchEditableSections,
  fetchRosterBatches,
  fetchSectionEditorGranted,
  saveRosterDraft,
  setSectionRosterEditor,
  type NewRosterDraft,
  type RosterBatch,
} from '../rosterImportService';
import type { GradeLevelRecord, SchoolYearRecord, SectionRecord, StudentRecord } from '../academicTypes';
import { RosterDraftReview } from './RosterDraftReview';

interface RosterImportPanelProps {
  schoolId: string | null;
  isLive: boolean;
  canManage: boolean;
  students: StudentRecord[];
  schoolYears: SchoolYearRecord[];
  gradeLevels: GradeLevelRecord[];
  sections: SectionRecord[];
  onRefresh: () => Promise<void>;
}

const field = 'mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal text-ink disabled:bg-surface-muted';
const primary = 'min-h-[42px] rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-50';
const secondary = 'min-h-[42px] rounded-md border border-line-strong px-4 text-sm font-medium text-ink disabled:opacity-50';

export function RosterImportPanel({
  schoolId, isLive, canManage, students, schoolYears, gradeLevels, sections, onRefresh,
}: RosterImportPanelProps) {
  const [format, setFormat] = useState<RosterNameFormat>('surname-first');
  const [source, setSource] = useState('');
  const [rows, setRows] = useState<ParsedRosterRow[]>([]);
  const [pdf, setPdf] = useState<NewRosterDraft['pdf']>(null);
  const [yearId, setYearId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [adviserSections, setAdviserSections] = useState<string[]>([]);
  const [granted, setGranted] = useState(false);
  const [batches, setBatches] = useState<RosterBatch[]>([]);
  const [openBatch, setOpenBatch] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadBatches = useCallback(async () => {
    if (!isLive || !schoolId) return;
    const result = await fetchRosterBatches(schoolId);
    if (result.ok === true) setBatches(result.data);
    else setError(result.error);
  }, [isLive, schoolId]);

  useEffect(() => {
    setOpenBatch(null);
    setBatches([]);
    setAdviserSections([]);
    if (!isLive || !schoolId) return;
    let current = true;
    void fetchEditableSections(schoolId).then((result) => {
      if (current && result.ok === true) setAdviserSections(result.data);
      if (current && result.ok === false) setError(result.error);
    });
    void loadBatches();
    return () => { current = false; };
  }, [isLive, schoolId, loadBatches]);

  // Demo mode is a local preview. The database re-checks every live action.
  const editable = useMemo(() => sections.filter((section) => section.status === 'active'
    && (!isLive || canManage || adviserSections.includes(section.id))), [sections, isLive, canManage, adviserSections]);
  const canEdit = !isLive || canManage || editable.length > 0;
  const matchingSections = editable.filter((section) => section.school_year_id === yearId && section.grade_level_id === gradeId);
  const section = matchingSections.find((candidate) => candidate.id === sectionId) ?? null;

  useEffect(() => {
    setGranted(false);
    if (!isLive || !canManage || !section?.adviser_teacher_id) return;
    let current = true;
    void fetchSectionEditorGranted(section.id, section.adviser_teacher_id).then((result) => {
      if (current && result.ok === true) setGranted(result.data);
    });
    return () => { current = false; };
  }, [isLive, canManage, section?.id, section?.adviser_teacher_id]);

  const existingPeople = useMemo(() => new Set(students.map((student) => rosterPersonKey({
    firstName: student.first_name, lastName: student.last_name,
  }))), [students]);
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(rosterPersonKey(row), (counts.get(rosterPersonKey(row)) ?? 0) + 1);

  const reset = () => { setSource(''); setRows([]); setPdf(null); setError(null); setNotice(null); };

  const parse = () => {
    const parsed = parseRosterText(source, format);
    setError(parsed.length > MAX_ROSTER_ROWS ? `A draft is limited to ${MAX_ROSTER_ROWS} rows.` : null);
    setNotice(null);
    setRows(parsed.length > MAX_ROSTER_ROWS ? [] : parsed);
  };

  const readPdf = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    reset();
    if (file.size > MAX_ROSTER_PDF_BYTES || !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Choose a PDF of 10 MB or less.');
      return;
    }
    setBusy(true);
    try {
      const data = await file.arrayBuffer();
      const text = await extractRosterPdfText(data);
      if (!text.trim()) throw new Error('No selectable text found. Scanned PDFs are not supported; paste the names instead.');
      setPdf({ name: file.name, data, sha256: await sha256Hex(data) });
      setSource(text);
      setNotice('PDF text extracted on this device. Delete headings and other non-learner lines, then parse.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The PDF could not be read.');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!schoolId || !section) return;
    setBusy(true);
    setError(null);
    const result = await saveRosterDraft({
      schoolId, schoolYearId: yearId, gradeLevelId: gradeId, sectionId: section.id,
      format, sourceText: source, rows, pdf,
    });
    setBusy(false);
    if (result.ok === false) { setError(result.error); return; }
    reset();
    setNotice(result.data.fileError
      ? `Draft saved, but the PDF was not stored (${result.data.fileError}). Cancel this draft and upload again if you need the file kept.`
      : 'Draft saved. Nobody has been enrolled.');
    setOpenBatch(result.data.id);
    await loadBatches();
  };

  const toggleGrant = async (allowed: boolean) => {
    if (!schoolId || !section) return;
    setBusy(true);
    setError(null);
    const result = await setSectionRosterEditor(schoolId, section.id, allowed);
    setBusy(false);
    if (result.ok === false) setError(result.error);
    else setGranted(allowed);
  };

  const sectionName = (id: string) => sections.find((candidate) => candidate.id === id)?.name ?? 'Section';

  return (
    <section className="rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Bulk Roster Intake</h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-muted">
            Paste a class list or load a text PDF, check every name, then save a draft. Nobody is enrolled until an
            administrator approves it.
          </p>
        </div>
        <span className="rounded-full border border-line px-3 py-1 text-xs text-ink-muted">Draft only</span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="block text-xs font-medium text-ink">
          School year
          <select value={yearId} onChange={(event) => { setYearId(event.target.value); setSectionId(''); }} disabled={!canEdit} className={field}>
            <option value="">Choose…</option>
            {schoolYears.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-ink">
          Grade level
          <select value={gradeId} onChange={(event) => { setGradeId(event.target.value); setSectionId(''); }} disabled={!canEdit} className={field}>
            <option value="">Choose…</option>
            {gradeLevels.map((grade) => <option key={grade.id} value={grade.id}>{grade.label}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-ink">
          Section
          <select value={section?.id ?? ''} onChange={(event) => setSectionId(event.target.value)} disabled={!canEdit} className={field}>
            <option value="">Choose…</option>
            {matchingSections.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
          </select>
        </label>
      </div>

      {isLive && canManage && section?.adviser_teacher_id && (
        <label className="mt-3 flex items-start gap-2 text-xs text-ink-secondary">
          <input type="checkbox" checked={granted} disabled={busy} onChange={(event) => void toggleGrant(event.target.checked)} className="mt-0.5" />
          Let this section's adviser prepare and correct roster drafts. This gives no grade-editing permission.
        </label>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <label className="block text-xs font-medium text-ink">
          Name format
          <select value={format} onChange={(event) => { setFormat(event.target.value as RosterNameFormat); setRows([]); }} disabled={!canEdit} className={field}>
            <option value="surname-first">Surname, Given Name Middle Name/Initial (recommended)</option>
            <option value="given-first">Given Name Middle Name Surname (review carefully)</option>
            <option value="columns">Tab-separated columns</option>
          </select>
        </label>
        <div className="rounded-md bg-surface-muted p-3 text-xs leading-relaxed text-ink-secondary">
          {format === 'surname-first' && <>Example: <strong>Dela Cruz, Juan D.</strong> · compound surnames before the comma are kept together.</>}
          {format === 'given-first' && <>Example: <strong>Juan D. Dela Cruz</strong> · splitting is ambiguous, so every row needs checking.</>}
          {format === 'columns' && <>Paste tab-separated columns in this order: <strong>Surname | Given Name | Middle Name/Initial | Suffix</strong>.</>}
        </div>
      </div>

      <label className="mt-4 block text-xs font-medium text-ink">
        Paste roster (one learner per line)
        <textarea value={source} onChange={(event) => { setSource(event.target.value); setRows([]); if (!event.target.value) setPdf(null); }} disabled={!canEdit} rows={6} placeholder={format === 'columns' ? 'Dela Cruz\tJuan\tD.\t\nSantos\tMaria Clara\tReyes\t' : 'Dela Cruz, Juan D.\nSantos, Maria Clara R.\nGarcia, Pedro Jr.'} className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted" />
      </label>
      <label className="mt-2 block text-xs text-ink-secondary">
        Optional: load a PDF roster (text PDFs only, 10 MB or less)
        <input type="file" accept="application/pdf,.pdf" onChange={(event) => void readPdf(event)} disabled={!canEdit || busy} className="mt-1 block text-xs" />
      </label>
      {pdf && <p className="mt-1 text-xs text-ink-muted">Source file: {pdf.name} (stored with the draft when you save)</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={parse} disabled={!canEdit || !source.trim()} className={primary}>Parse roster preview</button>
        <button type="button" onClick={reset} disabled={!source && rows.length === 0} className={secondary}>Clear</button>
      </div>

      {error && <p role="alert" className="mt-3 text-xs text-blocked">{error}</p>}
      {notice && <p role="status" className="mt-3 text-xs text-ink-secondary">{notice}</p>}

      {rows.length > 0 && (
        <div className="mt-5 space-y-3">
          <p className="text-xs text-ink-secondary">
            <strong className="text-ink">{rows.length}</strong> parsed row(s), <strong className="text-ink">{rows.filter((row) => row.warnings.length > 0).length}</strong> with warnings.
            Names are corrected and confirmed in the saved draft.
          </p>
          <div className="max-h-[420px] overflow-auto rounded-md border border-line">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead className="bg-surface-muted text-ink-muted">
                <tr><th className="px-3 py-2">Source line</th><th className="px-3 py-2">Surname</th><th className="px-3 py-2">Given name</th><th className="px-3 py-2">Middle name</th><th className="px-3 py-2">Suffix</th><th className="px-3 py-2">Check</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="max-w-[180px] px-3 py-2 align-top text-ink-muted">{row.lineNumber}. {row.sourceLine}</td>
                    <td className="px-3 py-2 align-top text-ink">{row.lastName}</td>
                    <td className="px-3 py-2 align-top text-ink">{row.firstName}</td>
                    <td className="px-3 py-2 align-top text-ink">{row.middleName}</td>
                    <td className="px-3 py-2 align-top text-ink">{row.suffix}</td>
                    <td className="max-w-[240px] px-3 py-2 align-top">
                      {existingPeople.has(rosterPersonKey(row)) && <p className="font-medium text-blocked">Possible existing learner</p>}
                      {(counts.get(rosterPersonKey(row)) ?? 0) > 1 && <p className="font-medium text-blocked">Repeated in this list</p>}
                      {row.warnings.map((warning) => <p key={warning} className="text-ink-muted">{warning}</p>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {isLive ? (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => void save()} disabled={busy || !section} className={primary}>Save draft</button>
              {!section && <span className="text-xs text-blocked">Choose school year, grade level and section first.</span>}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">Demonstration mode: drafts are not saved and nobody is enrolled.</p>
          )}
        </div>
      )}

      {batches.length > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <h3 className="text-sm font-semibold text-ink">Roster drafts</h3>
          <ul className="mt-2 divide-y divide-line text-xs">
            {batches.map((batch) => (
              <li key={batch.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-ink-secondary">
                  {sectionName(batch.section_id)} · {batch.source_kind} · {batch.created_at.slice(0, 10)} · <strong className="text-ink">{batch.status}</strong>
                </span>
                <button type="button" onClick={() => setOpenBatch(openBatch === batch.id ? null : batch.id)} className={secondary}>
                  {openBatch === batch.id ? 'Close' : 'Review'}
                </button>
              </li>
            ))}
          </ul>
          {batches.filter((batch) => batch.id === openBatch).map((batch) => (
            <RosterDraftReview
              key={batch.id}
              batch={batch}
              canManage={canManage}
              students={students}
              onChanged={async () => { await loadBatches(); await onRefresh(); }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
