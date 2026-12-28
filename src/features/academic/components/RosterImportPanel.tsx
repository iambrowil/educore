import { useMemo, useState } from 'react';
import { parseRosterText, rosterNameKey, type ParsedRosterRow, type RosterNameFormat } from '../rosterParser';
import type { StudentRecord } from '../academicTypes';

interface RosterImportPanelProps {
  students: StudentRecord[];
  canManage: boolean;
}

export function RosterImportPanel({ students, canManage }: RosterImportPanelProps) {
  const [format, setFormat] = useState<RosterNameFormat>('surname-first');
  const [source, setSource] = useState('');
  const [rows, setRows] = useState<ParsedRosterRow[]>([]);
  const [reviewed, setReviewed] = useState(false);

  const existingNames = useMemo(() => new Set(students.map((student) => rosterNameKey({
    firstName: student.first_name,
    middleName: student.middle_name ?? '',
    lastName: student.last_name,
    suffix: student.suffix ?? '',
  }))), [students]);

  const updateRow = (id: string, field: keyof Pick<ParsedRosterRow, 'firstName' | 'middleName' | 'lastName' | 'suffix'>, value: string) => {
    setRows((current) => current.map((row) => row.id === id ? { ...row, [field]: value } : row));
    setReviewed(false);
  };

  const parse = () => {
    setRows(parseRosterText(source, format));
    setReviewed(false);
  };

  const importedNameCounts = rows.reduce((counts, row) => {
    const key = rosterNameKey(row);
    if (key.replace(/\\|/g, '').length > 0) counts.set(key, (counts.get(key) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());
  const duplicateCount = rows.filter((row) => existingNames.has(rosterNameKey(row)) || (importedNameCounts.get(rosterNameKey(row)) ?? 0) > 1).length;
  const warningCount = rows.filter((row) => row.warnings.length > 0).length;

  return (
    <section className="rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Bulk Roster Intake · Draft Preview</h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-muted">
            Paste a class list, review every parsed name, and correct uncertain fields before any enrollment step.
            This preview does not save or enroll students.
          </p>
        </div>
        <span className="rounded-full border border-line px-3 py-1 text-xs text-ink-muted">No records created</span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <label className="block text-xs font-medium text-ink">
          Name format
          <select value={format} onChange={(event) => { setFormat(event.target.value as RosterNameFormat); setRows([]); }} disabled={!canManage} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal text-ink">
            <option value="surname-first">Surname, Given Name Middle Name/Initial (recommended)</option>
            <option value="given-first">Given Name Middle Name Surname (review carefully)</option>
            <option value="columns">Tab-separated columns</option>
          </select>
        </label>
        <div className="rounded-md bg-surface-muted p-3 text-xs leading-relaxed text-ink-secondary">
          {format === 'surname-first' && <>Example: <strong>Dela Cruz, Juan D.</strong> · compound surnames before the comma are kept together.</>}
          {format === 'given-first' && <>Example: <strong>Juan D. Dela Cruz</strong> · automatic splitting is ambiguous for compound surnames, so every row is flagged for manual verification.</>}
          {format === 'columns' && <>Paste tab-separated columns in this order: <strong>Surname | Given Name | Middle Name/Initial | Suffix</strong>.</>}
        </div>
      </div>

      <label className="mt-4 block text-xs font-medium text-ink">
        Paste roster (one learner per line)
        <textarea value={source} onChange={(event) => setSource(event.target.value)} disabled={!canManage} rows={6} placeholder={format === 'columns' ? 'Dela Cruz\tJuan\tD.\t\nSantos\tMaria Clara\tReyes\t' : 'Dela Cruz, Juan D.\nSantos, Maria Clara Reyes\nGarcia, Pedro Jr.'} className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted" />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={parse} disabled={!canManage || !source.trim()} className="min-h-[42px] rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-50">Parse roster preview</button>
        <button type="button" onClick={() => { setSource(''); setRows([]); setReviewed(false); }} disabled={!source && rows.length === 0} className="min-h-[42px] rounded-md border border-line-strong px-4 text-sm font-medium text-ink disabled:opacity-50">Clear</button>
      </div>

      {rows.length > 0 && (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-secondary">
            <span><strong className="text-ink">{rows.length}</strong> parsed row(s)</span>
            <span><strong className="text-ink">{warningCount}</strong> row(s) need attention</span>
            <span><strong className="text-ink">{duplicateCount}</strong> possible existing-name match(es)</span>
          </div>
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead className="bg-surface-muted text-ink-muted">
                <tr><th className="px-3 py-2">Source line</th><th className="px-3 py-2">Surname</th><th className="px-3 py-2">Given name</th><th className="px-3 py-2">Middle name</th><th className="px-3 py-2">Suffix</th><th className="px-3 py-2">Review</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => {
                  const duplicate = existingNames.has(rosterNameKey(row)) || (importedNameCounts.get(rosterNameKey(row)) ?? 0) > 1;
                  return (
                    <tr key={row.id}>
                      <td className="max-w-[180px] px-3 py-2 align-top text-ink-muted"><span title={row.sourceLine}>{row.lineNumber}. {row.sourceLine}</span></td>
                      {(['lastName', 'firstName', 'middleName', 'suffix'] as const).map((field) => (
                        <td key={field} className="px-2 py-2 align-top">
                          <input aria-label={`${field} for source line ${row.lineNumber}`} value={row[field]} onChange={(event) => updateRow(row.id, field, event.target.value)} disabled={!canManage} className="min-h-[36px] w-full min-w-[110px] rounded border border-line bg-surface px-2 text-xs text-ink disabled:bg-surface-muted" />
                        </td>
                      ))}
                      <td className="max-w-[220px] px-3 py-2 align-top">
                        {duplicate && <p className="font-medium text-blocked">Possible duplicate of an existing student</p>}
                        {row.warnings.map((warning) => <p key={warning} className="text-ink-muted">{warning}</p>)}
                        {!duplicate && row.warnings.length === 0 && <span className="text-verified">Parsed · verify before approval</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <label className="flex items-start gap-2 text-xs leading-relaxed text-ink-secondary">
            <input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} disabled={!canManage || warningCount > 0 || duplicateCount > 0} className="mt-0.5" />
            I reviewed the parsed names and confirmed they match the original roster. This is only a local review acknowledgement; it does not enroll or save records.
          </label>
          {(warningCount > 0 || duplicateCount > 0) && <p className="text-xs text-blocked">Resolve parser warnings and possible duplicate matches before marking this preview reviewed.</p>}
          {reviewed && <p role="status" className="text-xs text-verified">Preview reviewed. A persistent draft-import and approval workflow is still required before enrollment.</p>}
        </div>
      )}
    </section>
  );
}
