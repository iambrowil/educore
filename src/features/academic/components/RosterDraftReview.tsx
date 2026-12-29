import { useCallback, useEffect, useState } from 'react';
import {
  approveRosterImport,
  cancelRosterImport,
  createRosterFileUrl,
  fetchRosterDraft,
  submitRosterImport,
  updateRosterRow,
  type RosterBatch,
  type RosterDraftRow,
  type RosterEvent,
  type RosterMatch,
  type RosterResolution,
  type RosterResult,
} from '../rosterImportService';
import type { StudentRecord } from '../academicTypes';

interface RosterDraftReviewProps {
  batch: RosterBatch;
  canManage: boolean;
  students: StudentRecord[];
  onChanged: () => Promise<void>;
}

const input = 'min-h-[36px] w-full rounded border border-line bg-surface px-2 text-xs text-ink disabled:bg-surface-muted';
const button = 'min-h-[40px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink disabled:opacity-50';

export function RosterDraftReview({ batch, canManage, students, onChanged }: RosterDraftReviewProps) {
  const [rows, setRows] = useState<RosterDraftRow[]>([]);
  const [matches, setMatches] = useState<RosterMatch[]>([]);
  const [events, setEvents] = useState<RosterEvent[]>([]);
  const [filePath, setFilePath] = useState<string | null>(null);
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await fetchRosterDraft(batch.id);
    if (result.ok === false) { setError(result.error); return; }
    setRows(result.data.rows);
    setMatches(result.data.matches);
    setEvents(result.data.events);
    setFilePath(result.data.file?.storage_path ?? null);
    setDirty(new Set());
  }, [batch.id]);

  useEffect(() => { void load(); }, [load]);

  const open = batch.status === 'draft' || batch.status === 'submitted';
  const editable = open && (batch.status === 'draft' || canManage);
  const rowLocked = (row: RosterDraftRow) => !editable
    || (!canManage && (row.resolution === 'create_new' || row.resolution === 'use_existing'));

  const change = (id: string, patch: Partial<RosterDraftRow>) => {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row));
    setDirty((current) => new Set(current).add(id));
  };

  const saveRows = async () => {
    setBusy(true);
    setError(null);
    const failed: string[] = [];
    const unsaved = new Set<string>();
    try {
      for (const row of rows.filter((candidate) => dirty.has(candidate.id))) {
        const result = await updateRosterRow(row);
        if (result.ok === false) {
          unsaved.add(row.id);
          failed.push(`Line ${row.line_number}: ${result.error}`);
        }
      }
      if (failed.length === 0) await load();
      else {
        // Keep failed edits on screen. Saved rows advance to their new version.
        setRows((current) => current.map((row) => dirty.has(row.id) && !unsaved.has(row.id) ? { ...row, version: row.version + 1 } : row));
        setDirty(unsaved);
        setError(failed.join(' '));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save roster corrections. Check your connection and retry.');
    } finally {
      setBusy(false);
    }
  };

  const run = async (action: () => Promise<RosterResult<unknown>>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (result.ok === false) setError(result.error);
      else { await load(); await onChanged(); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The roster action failed. Check your connection and retry.');
    } finally {
      setBusy(false);
    }
  };

  const approve = () => {
    const count = rows.filter((row) => row.resolution !== 'skip').length;
    if (window.confirm(`Enroll ${count} learner(s) into this section? This creates the records.`)) {
      void run(() => approveRosterImport(batch.id));
    }
  };

  const cancel = () => {
    const reason = window.prompt('Why is this draft being cancelled?');
    if (reason?.trim()) void run(() => cancelRosterImport(batch.id, reason));
  };

  const viewFile = async () => {
    if (!filePath) return;
    try {
      const result = await createRosterFileUrl(filePath);
      if (result.ok === true) window.open(result.data, '_blank', 'noopener');
      else setError(result.error);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open the original PDF. Check your connection and retry.');
    }
  };

  return (
    <div className="mt-3 space-y-3 rounded-md border border-line p-3">
      {error && <p role="alert" className="text-xs text-blocked">{error}</p>}
      <div className="max-h-[520px] overflow-auto">
        <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
          <thead className="bg-surface-muted text-ink-muted">
            <tr>
              <th className="px-2 py-2">Source line</th><th className="px-2 py-2">Surname</th><th className="px-2 py-2">Given name</th>
              <th className="px-2 py-2">Middle</th><th className="px-2 py-2">Suffix</th><th className="px-2 py-2">Name checked</th>
              <th className="px-2 py-2">Action</th><th className="px-2 py-2">Identity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => {
              const found = matches.filter((match) => match.row_id === row.id);
              const records = found.filter((match) => match.match_kind === 'school_record');
              const locked = rowLocked(row) || busy;
              const label = `source line ${row.line_number}`;
              return (
                <tr key={row.id} className="align-top">
                  <td className="max-w-[180px] px-2 py-2 text-ink-muted">
                    {row.line_number}. {row.source_line}
                    {row.warnings.map((warning) => <p key={warning}>⚠ {warning}</p>)}
                  </td>
                  {(['last_name', 'first_name', 'middle_name', 'suffix'] as const).map((key) => (
                    <td key={key} className="px-1 py-2">
                      <input aria-label={`${key} for ${label}`} value={row[key]} disabled={locked} onChange={(event) => change(row.id, { [key]: event.target.value, name_confirmed: false })} className={`${input} min-w-[100px]`} />
                    </td>
                  ))}
                  <td className="px-2 py-3 text-center">
                    <input type="checkbox" aria-label={`Name checked for ${label}`} checked={row.name_confirmed} disabled={locked} onChange={(event) => change(row.id, { name_confirmed: event.target.checked })} />
                  </td>
                  <td className="px-1 py-2">
                    <select aria-label={`Action for ${label}`} value={row.resolution} disabled={locked} onChange={(event) => change(row.id, { resolution: event.target.value as RosterResolution })} className={`${input} min-w-[130px]`}>
                      <option value="pending">Undecided</option>
                      {(canManage || row.resolution === 'create_new') && <option value="create_new">New learner</option>}
                      {(canManage || row.resolution === 'use_existing') && <option value="use_existing">Existing learner</option>}
                      <option value="skip">Skip</option>
                    </select>
                  </td>
                  <td className="min-w-[230px] space-y-1 px-1 py-2">
                    {records.length > 0 && <p className="font-medium text-blocked">Possible match in school records</p>}
                    {found.some((match) => match.match_kind === 'within_draft') && <p className="font-medium text-blocked">Repeated in this draft</p>}
                    {canManage && row.resolution === 'create_new' && (
                      <>
                        <input aria-label={`Student number for ${label}`} placeholder="Student number" value={row.student_number ?? ''} disabled={locked} onChange={(event) => change(row.id, { student_number: event.target.value })} className={input} />
                        {found.length > 0 && <input aria-label={`Reason for new record for ${label}`} placeholder="Why is this a different person?" value={row.match_override_reason ?? ''} disabled={locked} onChange={(event) => change(row.id, { match_override_reason: event.target.value })} className={input} />}
                      </>
                    )}
                    {canManage && row.resolution === 'use_existing' && (
                      <select aria-label={`Existing learner for ${label}`} value={row.existing_student_id ?? ''} disabled={locked} onChange={(event) => change(row.id, { existing_student_id: event.target.value || null })} className={input}>
                        <option value="">Choose learner…</option>
                        {records.length > 0 && (
                          <optgroup label="Likely matches">
                            {records.map((match) => <option key={match.student_id} value={match.student_id ?? ''}>{match.display_name} · {match.student_number}</option>)}
                          </optgroup>
                        )}
                        <optgroup label="All active learners">
                          {students.filter((student) => student.status === 'active' && !records.some((match) => match.student_id === student.id))
                            .map((student) => <option key={student.id} value={student.id}>{student.last_name}, {student.first_name} · {student.student_number}</option>)}
                        </optgroup>
                      </select>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        {editable && (
          <>
            <button type="button" className={button} disabled={busy} onClick={() => rows.filter((row) => !rowLocked(row) && row.resolution !== 'skip' && !row.name_confirmed && row.warnings.length === 0).forEach((row) => change(row.id, { name_confirmed: true }))}>Tick names without warnings</button>
            <button type="button" className={button} disabled={busy || dirty.size === 0} onClick={() => void saveRows()}>Save corrections ({dirty.size})</button>
          </>
        )}
        {batch.status === 'draft' && <button type="button" className={button} disabled={busy || dirty.size > 0 || rows.length === 0} onClick={() => void run(() => submitRosterImport(batch.id))}>Submit for approval</button>}
        {batch.status === 'submitted' && canManage && <button type="button" className={button} disabled={busy || dirty.size > 0} onClick={approve}>Approve and enroll</button>}
        {editable && <button type="button" className={button} disabled={busy} onClick={cancel}>Cancel draft</button>}
        {filePath && <button type="button" className={button} onClick={() => void viewFile()}>View original PDF</button>}
      </div>

      <details className="text-xs text-ink-secondary">
        <summary>History ({events.length})</summary>
        <ul className="mt-1 space-y-0.5">
          {events.map((event) => (
            <li key={event.id}>
              {event.created_at.replace('T', ' ').slice(0, 16)} UTC · {event.action}
              {event.row_id && ` · line ${rows.find((row) => row.id === event.row_id)?.line_number ?? '?'}`}
              {event.reason && ` · ${event.reason}`}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
