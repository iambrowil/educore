import { useMemo, useState, type FormEvent } from 'react';
import { ArrowDownToLine, Check, CircleAlert, ClipboardList, FileUp, Plus, Search, ShieldCheck, Users, X } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useSchool } from '../features/school/SchoolContext';

type GradeLevel = 'Kinder' | 'Grade 1' | 'Grade 2' | 'Grade 3' | 'Grade 4' | 'Grade 5' | 'Grade 6' | 'Grade 7' | 'Grade 8' | 'Grade 9' | 'Grade 10' | 'Grade 11' | 'Grade 12';
type RowStatus = 'draft' | 'approved' | 'needs_review';
interface RosterRow { id: string; name: string; status: RowStatus; sourceLine: string; }

const GRADE_LEVELS: GradeLevel[] = ['Kinder','Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7','Grade 8','Grade 9','Grade 10','Grade 11','Grade 12'];
const SCHOOL_YEARS = ['SY 2025–2026', 'SY 2026–2027', 'SY 2027–2028'];
const SECTIONS = ['Mabini', 'Rizal', 'Bonifacio', 'Luna'];
const SAMPLE_NAMES = ['Dela Cruz, Andrea M.','Santos, Miguel R.','Reyes, Sofia L.','Garcia, Noah P.','Mendoza, Isla C.'];
const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
const parseName = (value: string) => value.replace(/^\s*\d+[.)]\s*/, '').trim();
const isValidNameFormat = (value: string) => /^[^,]+,\s*[\p{L}][\p{L}'’.-]*(?:\s+[\p{L}][\p{L}'’.-]*)*(?:\s+[\p{L}]\.)?$/u.test(value.trim());
const csvCell = (value: string) => { const safeValue = /^[=+\\-@]/.test(value.trimStart()) ? "'" + value : value; return '\"' + safeValue.replace(/\"/g, '\"\"') + '\"'; };

export function RosterWorkspacePage() {
  const { isAdmin, settings } = useSchool();
  const [schoolYear, setSchoolYear] = useState(settings.activeSchoolYear || 'SY 2026–2027');
  const [grade, setGrade] = useState<GradeLevel>('Grade 6');
  const [section, setSection] = useState('Mabini');
  const [search, setSearch] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [notice, setNotice] = useState('');
  const [rows, setRows] = useState<RosterRow[]>(() => SAMPLE_NAMES.map((name, index) => ({ id: `sample-${index + 1}`, name, status: 'draft', sourceLine: name })));
  const [approved, setApproved] = useState(false);

  const duplicateIds = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((row) => counts.set(normalize(row.name), (counts.get(normalize(row.name)) ?? 0) + 1));
    return new Set(rows.filter((row) => normalize(row.name) && (counts.get(normalize(row.name)) ?? 0) > 1).map((row) => row.id));
  }, [rows]);
  const invalidFormatIds = new Set(rows.filter((row) => row.name.trim() && !isValidNameFormat(row.name)).map((row) => row.id));
  const issueIds = new Set([...duplicateIds, ...invalidFormatIds, ...rows.filter((row) => !row.name.trim()).map((row) => row.id)]);
  const visibleRows = rows.filter((row) => row.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const issueCount = issueIds.size;
  const readyCount = rows.length - issueCount;
  const updateRow = (id: string, name: string) => {
    setRows((current) => current.map((row) => row.id === id ? { ...row, name, status: 'draft' } : { ...row, status: 'draft' }));
    setApproved(false);
    setNotice('');
  };
  const addBulkRows = (event: FormEvent) => {
    event.preventDefault();
    const names = bulkText.split(/\r?\n/).map(parseName).filter(Boolean);
    if (!names.length) { setNotice('Paste at least one learner name, one per line.'); return; }
    setRows((current) => [...current.map((row) => ({ ...row, status: 'draft' as const })), ...names.map((name) => ({ id: crypto.randomUUID(), name, status: 'draft' as const, sourceLine: name }))]);
    setBulkText('');
    setApproved(false);
    setNotice(`Added ${names.length} draft learner record(s). Review duplicates before approval.`);
  };
  const addOne = () => {
    setRows((current) => [...current.map((row) => ({ ...row, status: 'draft' as const })), { id: crypto.randomUUID(), name: '', status: 'needs_review', sourceLine: '' }]);
    setApproved(false);
    setNotice('A blank draft row was added. Enter the learner name before approval.');
  };
  const removeRow = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id).map((row) => ({ ...row, status: 'draft' as const })));
    setApproved(false);
  };
  const approveDraft = () => {
    if (!rows.length || issueCount > 0) {
      setNotice('Approval is blocked: add learner names and resolve duplicate entries first.');
      return;
    }
    setRows((current) => current.map((row) => ({ ...row, status: 'approved' })));
    setApproved(true);
    setNotice('Demo approval completed in this browser session only. No school roster was saved or uploaded.');
  };
  const downloadCsv = () => {
    const csv = ['School Year,Grade,Section,Learner Name,Status', ...rows.map((row) => [schoolYear, grade, section, row.name, row.status].map((value) => csvCell(String(value))).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'educore-synthetic-roster-draft.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  if (!isAdmin) {
    return <section className="rounded-xl border border-line bg-surface p-6"><div className="flex items-center gap-2 text-sm font-semibold text-ink"><ShieldCheck className="h-5 w-5" /> Admin access required</div><p className="mt-2 text-sm text-ink-secondary">Roster intake is an administrative workflow. Ask an authorized school Admin to manage this roster.</p></section>;
  }

  return (
    <div className="space-y-6">
      <PageHeader kicker="School Operations · Pilot workspace" title="Roster intake" description="Prepare a class roster, review names, resolve duplicate entries, and approve a draft." action={<button type="button" onClick={downloadCsv} className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted"><ArrowDownToLine className="h-4 w-4" /> Export draft</button>} />
      <div className="rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"><div className="flex items-center gap-2 font-semibold"><CircleAlert className="h-4 w-4" /> Demonstration data only</div><p className="mt-1 text-xs leading-relaxed">This pilot screen uses synthetic learner names and browser memory only. It is not connected to Supabase, does not upload records, and does not approve a real school roster.</p></div>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface p-4"><p className="text-xs font-medium text-ink-muted">Draft learners</p><p className="mt-2 font-display text-3xl font-semibold tabular-nums text-ink">{rows.length}</p></div>
        <div className="rounded-xl border border-line bg-surface p-4"><p className="text-xs font-medium text-ink-muted">Ready for review</p><p className="mt-2 font-display text-3xl font-semibold tabular-nums text-ink">{readyCount}</p></div>
        <div className="rounded-xl border border-line bg-surface p-4"><p className="text-xs font-medium text-ink-muted">Issues to resolve</p><p className="mt-2 font-display text-3xl font-semibold tabular-nums text-ink">{issueCount}</p></div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="mb-4 flex items-center gap-2"><ClipboardList className="h-5 w-5 text-navy" /><h2 className="text-base font-semibold text-ink">Class details</h2></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-ink-secondary">School year<select value={schoolYear} onChange={(event) => { setSchoolYear(event.target.value); setRows((current) => current.map((row) => ({ ...row, status: 'draft' }))); setApproved(false); }} className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-canvas px-3 text-sm font-normal text-ink">{SCHOOL_YEARS.map((year) => <option key={year}>{year}</option>)}</select></label>
          <label className="text-xs font-semibold text-ink-secondary">Grade level<select value={grade} onChange={(event) => { setGrade(event.target.value as GradeLevel); setRows((current) => current.map((row) => ({ ...row, status: 'draft' }))); setApproved(false); }} className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-canvas px-3 text-sm font-normal text-ink">{GRADE_LEVELS.map((level) => <option key={level}>{level}</option>)}</select></label>
          <label className="text-xs font-semibold text-ink-secondary">Section<select value={section} onChange={(event) => { setSection(event.target.value); setRows((current) => current.map((row) => ({ ...row, status: 'draft' }))); setApproved(false); }} className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-canvas px-3 text-sm font-normal text-ink">{SECTIONS.map((name) => <option key={name}>{name}</option>)}</select></label>
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <form onSubmit={addBulkRows} className="space-y-3 rounded-xl border border-line bg-surface p-5">
          <div className="flex items-center gap-2"><FileUp className="h-5 w-5 text-navy" /><h2 className="text-base font-semibold text-ink">Bulk add learners</h2></div>
          <p className="text-xs leading-relaxed text-ink-secondary">Paste one learner per line. Preferred format: <strong>Surname, Given Name M.</strong> Numbered lists are accepted.</p>
          <textarea value={bulkText} onChange={(event) => setBulkText(event.target.value)} rows={8} placeholder={'Dela Cruz, Juan D.\nSantos, Maria L.\nReyes, Pedro A.'} className="w-full resize-y rounded-lg border border-line-strong bg-canvas p-3 font-mono text-sm text-ink placeholder:text-ink-muted" />
          <button type="submit" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-navy-hover"><Plus className="h-4 w-4" /> Add draft learners</button>
        </form>
        <div className="space-y-3 rounded-xl border border-line bg-surface p-5">
          <div className="flex items-center gap-2"><Users className="h-5 w-5 text-navy" /><h2 className="text-base font-semibold text-ink">Roster review</h2></div>
          <div className="grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg bg-canvas p-3"><span className="text-ink-muted">Target class</span><p className="mt-1 font-semibold text-ink">{grade} · {section || 'Unnamed section'}</p></div><div className="rounded-lg bg-canvas p-3"><span className="text-ink-muted">School year</span><p className="mt-1 font-semibold text-ink">{schoolYear || 'Not set'}</p></div></div>
          <p className="text-xs leading-relaxed text-ink-secondary">Names remain editable until approval. Duplicate names are flagged for human review; the system never merges learners automatically.</p>
          <button type="button" onClick={addOne} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-muted"><Plus className="h-4 w-4" /> Add one learner</button>
        </div>
      </section>

      {notice && <p role="status" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink-secondary">{notice}</p>}

      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div><h2 className="text-base font-semibold text-ink">Learner records</h2><p className="mt-0.5 text-xs text-ink-muted">{rows.length} row(s) · {approved ? 'Demo approved' : 'Draft review'}</p></div>
          <label className="relative block"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search learner" className="min-h-10 w-full rounded-lg border border-line-strong bg-canvas pl-9 pr-3 text-sm text-ink sm:w-56" /></label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-surface-muted text-xs text-ink-muted"><tr><th className="px-4 py-3 font-semibold">#</th><th className="px-4 py-3 font-semibold">Learner name</th><th className="px-4 py-3 font-semibold">Review status</th><th className="px-4 py-3 text-right font-semibold">Action</th></tr></thead>
            <tbody className="divide-y divide-line">{visibleRows.map((row, index) => {
              const duplicate = duplicateIds.has(row.id);
              const empty = !row.name.trim();
              const invalidFormat = invalidFormatIds.has(row.id);
              return <tr key={row.id} className={duplicate || empty ? 'bg-amber-50/60 dark:bg-amber-950/15' : ''}>
                <td className="px-4 py-3 text-xs text-ink-muted">{index + 1}</td>
                <td className="px-4 py-2"><input value={row.name} onChange={(event) => updateRow(row.id, event.target.value)} aria-label={`Learner name ${index + 1}`} className="min-h-10 w-full rounded-md border border-line-strong bg-canvas px-3 text-sm text-ink" placeholder="Surname, Given M." /></td>
                <td className="px-4 py-3">{duplicate ? <span className="text-xs font-semibold text-review">Possible duplicate</span> : empty ? <span className="text-xs font-semibold text-blocked">Name required</span> : invalidFormat ? <span className="text-xs font-semibold text-review">Use Surname, Given M.</span> : row.status === 'approved' ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-verified"><Check className="h-3.5 w-3.5" /> Demo approved</span> : <span className="text-xs text-ink-secondary">Draft</span>}</td>
                <td className="px-4 py-3 text-right"><button type="button" onClick={() => removeRow(row.id)} aria-label={`Remove learner row ${index + 1}`} className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-blocked"><X className="h-4 w-4" /></button></td>
              </tr>;
            })}</tbody>
          </table>
          {visibleRows.length === 0 && <p className="p-8 text-center text-sm text-ink-muted">No learner names match your search.</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4">
          <p className="text-xs text-ink-muted">Approval is simulated and is not saved to the school database.</p>
          <button type="button" onClick={approveDraft} disabled={!rows.length || issueCount > 0 || approved} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-navy-hover disabled:cursor-not-allowed disabled:opacity-45"><ShieldCheck className="h-4 w-4" /> {approved ? 'Demo approved' : 'Approve draft'}</button>
        </div>
      </section>
    </div>
  );
}
