import { useMemo, useState } from 'react';
import { parseRosterText, rosterNameKey, type ParsedRosterRow, type RosterNameFormat } from '../rosterParser';
import type { GradeLevelRecord, SchoolYearRecord, SectionRecord, StudentRecord } from '../academicTypes';

interface RosterImportPanelProps {
  students: StudentRecord[];
  canManage: boolean;
  schoolYears: SchoolYearRecord[];
  gradeLevels: GradeLevelRecord[];
  sections: SectionRecord[];
}

export function RosterImportPanel({ students, canManage, schoolYears, gradeLevels, sections }: RosterImportPanelProps) {
  const [format, setFormat] = useState<RosterNameFormat>('surname-first');
  const [source, setSource] = useState('');
  const [rows, setRows] = useState<ParsedRosterRow[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [schoolYearId, setSchoolYearId] = useState(schoolYears.find((year) => year.status === 'active')?.id ?? '');
  const [gradeLevelId, setGradeLevelId] = useState('');
  const [sectionId, setSectionId] = useState('');

  const existingNames = useMemo(() => new Set(students.map((student) => rosterNameKey({
    firstName: student.first_name,
    middleName: student.middle_name ?? '',
    lastName: student.last_name,
    suffix: student.suffix ?? '',
  }))), [students]);

  const availableSections = sections.filter((section) =>
    section.status === 'active'
    && (!schoolYearId || section.school_year_id === schoolYearId)
    && (!gradeLevelId || section.grade_level_id === gradeLevelId),
  );
  const selectedYear = schoolYears.find((year) => year.id === schoolYearId);
  const selectedGrade = gradeLevels.find((grade) => grade.id === gradeLevelId);
  const selectedSection = sections.find((section) => section.id === sectionId);

  const updateRow = (id: string, field: keyof Pick<ParsedRosterRow, 'firstName' | 'middleName' | 'lastName' | 'suffix'>, value: string) => {
    setRows((current) => current.map((row) => row.id === id ? { ...row, [field]: value } : row));
    setReviewed(false);
  };

  const parse = () => {
    setRows(parseRosterText(source, format));
    setReviewed(false);
  };

  const importedNameCounts = rows.reduce((counts, row) => {
    const hasName = Boolean(row.firstName.trim() || row.middleName.trim() || row.lastName.trim() || row.suffix.trim());
    const key = rosterNameKey(row);
    if (hasName) counts.set(key, (counts.get(key) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());
  const duplicateCount = rows.filter((row) => {
    const hasName = Boolean(row.firstName.trim() || row.middleName.trim() || row.lastName.trim() || row.suffix.trim());
    return hasName && (existingNames.has(rosterNameKey(row)) || (importedNameCounts.get(rosterNameKey(row)) ?? 0) > 1);
  }).length;
  const warningCount = rows.filter((row) => row.warnings.length > 0).length;
  const readyToReview = rows.length > 0 && warningCount === 0 && duplicateCount === 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <div className="border-b border-line bg-gradient-to-r from-navy-soft via-surface to-surface px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-navy">Students & classes · Roster intake</p>
            <h2 className="mt-1 text-xl font-semibold text-ink">Prepare a class roster</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              Paste a list, choose its school context, and review every name before any enrollment step.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary">
            <span className="h-2 w-2 rounded-full bg-review" /> Draft preview only
          </span>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-xs font-semibold text-ink">
            School year
            <select value={schoolYearId} onChange={(event) => { setSchoolYearId(event.target.value); setSectionId(''); setReviewed(false); }} disabled={!canManage} className="form-control mt-1.5 text-sm font-normal">
              <option value="">Choose school year</option>
              {schoolYears.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-ink">
            Grade level
            <select value={gradeLevelId} onChange={(event) => { setGradeLevelId(event.target.value); setSectionId(''); setReviewed(false); }} disabled={!canManage} className="form-control mt-1.5 text-sm font-normal">
              <option value="">Choose grade level</option>
              {gradeLevels.filter((grade) => grade.is_active).map((grade) => <option key={grade.id} value={grade.id}>{grade.label}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-ink">
            Section
            <select value={sectionId} onChange={(event) => { setSectionId(event.target.value); setReviewed(false); }} disabled={!canManage || availableSections.length === 0} className="form-control mt-1.5 text-sm font-normal">
              <option value="">Choose section (optional)</option>
              {availableSections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
            </select>
          </label>
        </div>
        <p className="rounded-lg border border-line bg-surface-muted px-3 py-2.5 text-xs leading-relaxed text-ink-secondary">
          <strong className="text-ink">Preview context:</strong> {[selectedYear?.label, selectedGrade?.label, selectedSection?.name].filter(Boolean).join(' · ') || 'Not selected'}.
          {' '}These selections help identify the intended class but are not saved or assigned to learners by this preview.
        </p>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <label className="block text-xs font-semibold text-ink">
            Name format
            <select value={format} onChange={(event) => { setFormat(event.target.value as RosterNameFormat); setRows([]); setReviewed(false); }} disabled={!canManage} className="form-control mt-1.5 text-sm font-normal">
              <option value="surname-first">Surname, Given Name Middle Name/Initial</option>
              <option value="given-first">Given Name Middle Name Surname</option>
              <option value="columns">Tab-separated columns</option>
            </select>
          </label>
          <div className="rounded-lg border border-line bg-surface-muted p-3 text-xs leading-relaxed text-ink-secondary">
            {format === 'surname-first' && <>Recommended. Example: <strong className="text-ink">Dela Cruz, Juan D.</strong> Compound surnames before the comma stay together.</>}
            {format === 'given-first' && <>Example: <strong className="text-ink">Juan D. Dela Cruz</strong>. Compound surnames are ambiguous, so every row needs manual review.</>}
            {format === 'columns' && <>Paste tab-separated columns in this order: <strong className="text-ink">Surname · Given Name · Middle Name/Initial · Suffix</strong>.</>}
          </div>
        </div>

        <label className="block text-xs font-semibold text-ink">
          Paste roster <span className="font-normal text-ink-muted">(one learner per line)</span>
          <textarea value={source} onChange={(event) => { setSource(event.target.value); setReviewed(false); }} disabled={!canManage} rows={6} placeholder={format === 'columns' ? 'Dela Cruz\tJuan\tD.\t\nSantos\tMaria Clara\tReyes\t' : 'Dela Cruz, Juan D.\nSantos, Maria Clara Reyes\nGarcia, Pedro Jr.'} className="form-control mt-1.5 min-h-36 resize-y text-sm leading-relaxed" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={parse} disabled={!canManage || !source.trim()} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-hover disabled:cursor-not-allowed disabled:opacity-50">Preview names</button>
          <button type="button" onClick={() => { setSource(''); setRows([]); setReviewed(false); }} disabled={!source && rows.length === 0} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50">Clear</button>
          <span className="text-xs text-ink-muted">No records are created at this stage.</span>
        </div>

        {rows.length > 0 && (
          <div className="space-y-4 border-t border-line pt-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Parsed rows</p><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{rows.length}</p></div>
              <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Need attention</p><p className="mt-1 text-2xl font-semibold tabular-nums text-review">{warningCount}</p></div>
              <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Possible duplicates</p><p className="mt-1 text-2xl font-semibold tabular-nums text-blocked">{duplicateCount}</p></div>
              <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Ready to review</p><p className="mt-1 text-2xl font-semibold tabular-nums text-verified">{readyToReview ? rows.length : 0}</p></div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Check each learner's name</h3>
              <p className="text-xs text-ink-muted">You can correct any field before continuing.</p>
            </div>
            <div className="data-table-wrap rounded-xl border border-line">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="bg-surface-muted text-xs text-ink-muted">
                  <tr><th className="px-3 py-3">Line</th><th className="px-3 py-3">Surname</th><th className="px-3 py-3">Given name</th><th className="px-3 py-3">Middle name</th><th className="px-3 py-3">Suffix</th><th className="px-3 py-3">Review notes</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((row) => {
                    const hasName = Boolean(row.firstName.trim() || row.middleName.trim() || row.lastName.trim() || row.suffix.trim());
                    const duplicate = hasName && (existingNames.has(rosterNameKey(row)) || (importedNameCounts.get(rosterNameKey(row)) ?? 0) > 1);
                    return (
                      <tr key={row.id} className="align-top">
                        <td className="px-3 py-3 text-xs text-ink-muted">{row.lineNumber}</td>
                        {(['lastName', 'firstName', 'middleName', 'suffix'] as const).map((field) => (
                          <td key={field} className="px-2 py-2">
                            <input aria-label={`${field} for source line ${row.lineNumber}`} value={row[field]} onChange={(event) => updateRow(row.id, field, event.target.value)} disabled={!canManage} className="form-control min-w-[110px] text-sm" />
                          </td>
                        ))}
                        <td className="max-w-[240px] px-3 py-3 text-xs leading-relaxed">
                          {duplicate && <p className="font-medium text-blocked">Possible duplicate name</p>}
                          {row.warnings.map((warning) => <p key={warning} className="text-review">{warning}</p>)}
                          {!duplicate && row.warnings.length === 0 && <span className="font-medium text-verified">Ready for manual confirmation</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <label className="flex items-start gap-3 rounded-lg border border-line bg-surface-muted p-3 text-sm leading-relaxed text-ink-secondary">
              <input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} disabled={!canManage || !readyToReview} className="mt-0.5 h-4 w-4 shrink-0 accent-navy" />
              <span>I checked the parsed names against the original roster. This is a local preview acknowledgement only; it does not save records or enroll learners.</span>
            </label>
            {(warningCount > 0 || duplicateCount > 0) && <p role="alert" className="rounded-lg border border-review/30 bg-review-soft p-3 text-xs text-review">Resolve parser warnings and possible duplicate matches before marking this preview reviewed. Name matches are warnings, not proof that two learners are the same person.</p>}
            {reviewed && <p role="status" className="rounded-lg border border-verified/30 bg-verified-soft p-3 text-xs text-verified">Preview checked. A persistent draft-import, approval, and audit workflow is still required before enrollment.</p>}
          </div>
        )}
      </div>
    </section>
  );
}
