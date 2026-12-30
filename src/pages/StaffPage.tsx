import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PageContainer } from '../components/ui/PageContainer';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { buildStaffView, type Duty, type StaffData, type Teacher } from '../features/staff/staffModel';
import { fetchStaffData, reassignAdvisory, reassignClass, removeStaffAccess, restoreStaffAccess } from '../features/staff/staffService';

const field = 'min-h-[44px] w-full rounded-md border border-line bg-canvas px-3 text-sm';
const button = 'min-h-[44px] rounded-md border border-line bg-surface px-4 text-sm font-medium disabled:opacity-50';

type Action =
  | { type: 'remove'; teacher: Teacher }
  | { type: 'restore'; teacher: Teacher }
  | { type: 'reassign'; duty: Duty };

export function StaffPage() {
  const { activeMembership, hasPermission } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canReassign = hasPermission('academics.manage');
  const [data, setData] = useState<StaffData | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!schoolId) return;
    try {
      setData(await fetchStaffData(schoolId));
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Could not load staff.');
    }
  }, [schoolId]);

  useEffect(() => { setData(null); setAction(null); void load(); }, [load]);

  const open = (next: Action) => {
    setAction(next);
    setReason('');
    setTeacherId('');
    setEndsOn('');
    setError(null);
    setNotice(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!action) return;
    setBusy(true);
    setError(null);
    try {
      if (action.type === 'remove') await removeStaffAccess(action.teacher.membershipId, reason);
      else if (action.type === 'restore') await restoreStaffAccess(action.teacher.membershipId, reason);
      else if (action.duty.kind === 'class') await reassignClass(action.duty.id, teacherId, reason, endsOn || null);
      else await reassignAdvisory(action.duty.id, teacherId, reason);
      setNotice('Saved.');
      setAction(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The change was not saved.');
    } finally {
      setBusy(false);
    }
  };

  const today = new Date().toLocaleDateString('en-CA');
  const view = data ? buildStaffView(data, today) : null;
  const nameOf = (id: string | null) => view?.teachers.find((t) => t.teacherId === id)?.name ?? 'No teacher';
  const uncovered = view?.duties.filter((d) => d.needsTeacher).length ?? 0;

  const form = (key: string) => action && key === (action.type === 'reassign' ? action.duty.id : action.teacher.teacherId) && (
    <form onSubmit={(event) => void submit(event)} className="mt-3 space-y-3 rounded-md border border-line bg-canvas p-3">
      {action.type === 'remove' && (
        <p className="text-sm">{action.teacher.name} will lose access to this school immediately. Their records are kept.</p>
      )}
      {action.type === 'reassign' && (
        <>
          <label className="block text-xs font-semibold">
            New teacher
            <select required value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className={`mt-1 ${field}`}>
              <option value="">Choose a teacher</option>
              {view?.teachers.filter((t) => t.active).map((t) => <option key={t.teacherId} value={t.teacherId}>{t.name}</option>)}
            </select>
          </label>
          {action.duty.kind === 'class' && (
            <label className="block text-xs font-semibold">
              Acting until (leave blank for a permanent change)
              <input type="date" min={today} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} className={`mt-1 ${field}`} />
            </label>
          )}
        </>
      )}
      <label className="block text-xs font-semibold">
        Reason (recorded in the audit log)
        <input required minLength={5} value={reason} onChange={(e) => setReason(e.target.value)} className={`mt-1 ${field}`} />
      </label>
      {error && <p role="alert" className="text-sm font-medium">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={button}>{busy ? 'Saving…' : 'Confirm'}</button>
        <button type="button" disabled={busy} className={button} onClick={() => setAction(null)}>Cancel</button>
      </div>
    </form>
  );

  return (
    <PageContainer>
      <PageHeader title="Staff" description="Remove a teacher's access and hand their classes to someone else." />
      {error && !action && <p role="alert" className="rounded-md border border-line bg-surface p-3 text-sm">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-line bg-surface p-3 text-sm">{notice}</p>}
      {!view && !error && <p className="text-sm text-ink-secondary">Loading staff…</p>}
      {view && (
        <>
          <section className="rounded-xl border border-line bg-surface p-4">
            <h2 className="font-semibold">Teachers</h2>
            {view.teachers.length === 0 && <p className="mt-2 text-sm text-ink-secondary">No teacher accounts yet.</p>}
            <ul className="mt-2 divide-y divide-line">
              {view.teachers.map((teacher) => (
                <li key={teacher.teacherId} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{teacher.name}</p>
                      <p className="text-xs text-ink-secondary">{teacher.email} · {teacher.active ? 'Active' : teacher.status === 'suspended' ? 'Access removed' : 'Inactive'}</p>
                    </div>
                    {teacher.status === 'active' && <button type="button" className={button} onClick={() => open({ type: 'remove', teacher })}>Remove access</button>}
                    {teacher.status === 'suspended' && <button type="button" className={button} onClick={() => open({ type: 'restore', teacher })}>Restore access</button>}
                  </div>
                  {form(teacher.teacherId)}
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-xl border border-line bg-surface p-4">
            <h2 className="font-semibold">Classes and advisories</h2>
            <p className="mt-1 text-sm text-ink-secondary">
              {uncovered ? `${uncovered} without an active teacher, listed first.` : 'Every class and advisory has an active teacher.'}
            </p>
            <ul className="mt-2 divide-y divide-line">
              {view.duties.map((duty) => (
                <li key={duty.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{duty.title}</p>
                      <p className="text-xs text-ink-secondary">
                        {duty.needsTeacher ? `Needs a teacher${duty.teacherId ? `. Last assigned: ${nameOf(duty.teacherId)}` : ''}` : nameOf(duty.teacherId)}
                        {duty.acting ? ` · Acting: ${nameOf(duty.acting.teacherId)}${duty.acting.until ? ` until ${duty.acting.until}` : ''}` : ''}
                      </p>
                    </div>
                    {canReassign && <button type="button" className={button} onClick={() => open({ type: 'reassign', duty })}>Reassign</button>}
                  </div>
                  {form(duty.id)}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </PageContainer>
  );
}
