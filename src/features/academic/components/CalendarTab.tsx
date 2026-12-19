import { useState, type FormEvent } from 'react';
import {
  academicPeriodSchema,
  extractFieldErrors,
  schoolYearSchema,
} from '../academicSchemas';
import { createAcademicPeriod, createSchoolYear } from '../academicService';
import type {
  AcademicPeriodRecord,
  AcademicPeriodType,
  SchoolYearRecord,
  SchoolYearStatus,
} from '../academicTypes';

interface CalendarTabProps {
  schoolId: string | null;
  canManage: boolean;
  isLive: boolean;
  schoolYears: SchoolYearRecord[];
  academicPeriods: AcademicPeriodRecord[];
  onRefresh: () => Promise<void>;
}

export function CalendarTab({
  schoolId,
  canManage,
  isLive,
  schoolYears,
  academicPeriods,
  onRefresh,
}: CalendarTabProps) {
  const [syCode, setSyCode] = useState('');
  const [syLabel, setSyLabel] = useState('');
  const [syStart, setSyStart] = useState('');
  const [syEnd, setSyEnd] = useState('');
  const [syStatus, setSyStatus] = useState<SchoolYearStatus>('planned');
  const [syErrors, setSyErrors] = useState<Record<string, string>>({});
  const [syNotice, setSyNotice] = useState<string | null>(null);
  const [sySaving, setSySaving] = useState(false);

  const [selectedSyId, setSelectedSyId] = useState('');
  const [pCode, setPCode] = useState('');
  const [pLabel, setPLabel] = useState('');
  const [pType, setPType] = useState<AcademicPeriodType>('term');
  const [pSeq, setPSeq] = useState('1');
  const [pStart, setPStart] = useState('');
  const [pEnd, setPEnd] = useState('');
  const [pErrors, setPErrors] = useState<Record<string, string>>({});
  const [pNotice, setPNotice] = useState<string | null>(null);
  const [pSaving, setPSaving] = useState(false);

  const activeSyId = selectedSyId || schoolYears[0]?.id || '';

  const handleCreateSchoolYear = async (event: FormEvent) => {
    event.preventDefault();
    setSyErrors({});
    setSyNotice(null);

    const parsed = schoolYearSchema.safeParse({
      code: syCode,
      label: syLabel,
      start_date: syStart,
      end_date: syEnd,
      status: syStatus,
    });
    if (!parsed.success) {
      setSyErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setSyNotice(
        'Input validated successfully. Connect Supabase and sign in as an authorized administrator to save school years.',
      );
      return;
    }

    setSySaving(true);
    const res = await createSchoolYear(schoolId, parsed.data);
    setSySaving(false);

    if (!res.ok) {
      setSyErrors({ form: res.error ?? 'Could not create school year.' });
      return;
    }

    setSyCode('');
    setSyLabel('');
    setSyStart('');
    setSyEnd('');
    setSyNotice('School year saved.');
    await onRefresh();
  };

  const handleCreatePeriod = async (event: FormEvent) => {
    event.preventDefault();
    setPErrors({});
    setPNotice(null);

    const parsed = academicPeriodSchema.safeParse({
      school_year_id: activeSyId || '00000000-0000-4000-8000-000000000001',
      code: pCode,
      label: pLabel,
      period_type: pType,
      sequence_no: pSeq,
      start_date: pStart,
      end_date: pEnd,
    });
    if (!parsed.success) {
      setPErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setPNotice(
        'Academic period validated successfully. Connect Supabase to save configurable periods to this school year.',
      );
      return;
    }

    setPSaving(true);
    const res = await createAcademicPeriod(schoolId, parsed.data);
    setPSaving(false);

    if (!res.ok) {
      setPErrors({ form: res.error ?? 'Could not create academic period.' });
      return;
    }

    setPCode('');
    setPLabel('');
    setPStart('');
    setPEnd('');
    setPNotice('Academic period saved.');
    await onRefresh();
  };

  const periodsForYear = academicPeriods.filter(
    (period) => !activeSyId || period.school_year_id === activeSyId,
  );

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* School Year Form */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Add School Year</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Each school year keeps its own independent academic-period configuration.
          </p>

          <form onSubmit={handleCreateSchoolYear} noValidate className="mt-4 space-y-3.5">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="sy-code" className="block text-xs font-medium text-ink">Code</label>
                <input
                  id="sy-code"
                  type="text"
                  value={syCode}
                  onChange={(e) => setSyCode(e.target.value)}
                  placeholder="SY2026-2027"
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {syErrors.code && <p className="mt-1 text-xs text-blocked">{syErrors.code}</p>}
              </div>
              <div>
                <label htmlFor="sy-status" className="block text-xs font-medium text-ink">Status</label>
                <select
                  id="sy-status"
                  value={syStatus}
                  onChange={(e) => setSyStatus(e.target.value as SchoolYearStatus)}
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                >
                  <option value="planned">Planned</option>
                  <option value="active">Active</option>
                  <option value="locked">Locked</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="sy-label" className="block text-xs font-medium text-ink">Display label</label>
              <input
                id="sy-label"
                type="text"
                value={syLabel}
                onChange={(e) => setSyLabel(e.target.value)}
                placeholder="School Year 2026–2027"
                disabled={isLive && !canManage}
                className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
              {syErrors.label && <p className="mt-1 text-xs text-blocked">{syErrors.label}</p>}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="sy-start" className="block text-xs font-medium text-ink">Start date</label>
                <input
                  id="sy-start"
                  type="date"
                  value={syStart}
                  onChange={(e) => setSyStart(e.target.value)}
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {syErrors.start_date && <p className="mt-1 text-xs text-blocked">{syErrors.start_date}</p>}
              </div>
              <div>
                <label htmlFor="sy-end" className="block text-xs font-medium text-ink">End date</label>
                <input
                  id="sy-end"
                  type="date"
                  value={syEnd}
                  onChange={(e) => setSyEnd(e.target.value)}
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {syErrors.end_date && <p className="mt-1 text-xs text-blocked">{syErrors.end_date}</p>}
              </div>
            </div>

            {syErrors.form && <p role="alert" className="text-xs font-medium text-blocked">{syErrors.form}</p>}
            {syNotice && <p role="status" className="text-xs font-medium text-verified">{syNotice}</p>}

            <button
              type="submit"
              disabled={sySaving || (isLive && !canManage)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
            >
              {sySaving ? 'Saving…' : isLive ? 'Save school year' : 'Validate school year'}
            </button>
          </form>
        </section>

        {/* Academic Period Form */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Add Academic Period</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Supports 3-term, 4-quarter, semester, trimester, summer, or custom schedules.
          </p>

          <form onSubmit={handleCreatePeriod} noValidate className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="ap-sy" className="block text-xs font-medium text-ink">School year</label>
              <select
                id="ap-sy"
                value={activeSyId}
                onChange={(e) => setSelectedSyId(e.target.value)}
                disabled={!isLive || !canManage || schoolYears.length === 0}
                className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                {schoolYears.length === 0 ? (
                  <option value="">Create or connect a school year first</option>
                ) : (
                  schoolYears.map((sy) => (
                    <option key={sy.id} value={sy.id}>
                      {sy.label} ({sy.code})
                    </option>
                  ))
                )}
              </select>
              {pErrors.school_year_id && <p className="mt-1 text-xs text-blocked">{pErrors.school_year_id}</p>}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <div>
                <label htmlFor="ap-code" className="block text-xs font-medium text-ink">Code</label>
                <input
                  id="ap-code"
                  type="text"
                  value={pCode}
                  onChange={(e) => setPCode(e.target.value)}
                  placeholder="T1 or Q1"
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {pErrors.code && <p className="mt-1 text-xs text-blocked">{pErrors.code}</p>}
              </div>
              <div>
                <label htmlFor="ap-type" className="block text-xs font-medium text-ink">Type</label>
                <select
                  id="ap-type"
                  value={pType}
                  onChange={(e) => setPType(e.target.value as AcademicPeriodType)}
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                >
                  <option value="term">Term</option>
                  <option value="quarter">Quarter</option>
                  <option value="trimester">Trimester</option>
                  <option value="semester">Semester</option>
                  <option value="summer">Summer</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label htmlFor="ap-seq" className="block text-xs font-medium text-ink">Sequence</label>
                <input
                  id="ap-seq"
                  type="number"
                  min={1}
                  max={20}
                  value={pSeq}
                  onChange={(e) => setPSeq(e.target.value)}
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {pErrors.sequence_no && <p className="mt-1 text-xs text-blocked">{pErrors.sequence_no}</p>}
              </div>
            </div>

            <div>
              <label htmlFor="ap-label" className="block text-xs font-medium text-ink">Label</label>
              <input
                id="ap-label"
                type="text"
                value={pLabel}
                onChange={(e) => setPLabel(e.target.value)}
                placeholder="Term 1 or Quarter 1"
                disabled={isLive && !canManage}
                className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
              {pErrors.label && <p className="mt-1 text-xs text-blocked">{pErrors.label}</p>}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="ap-start" className="block text-xs font-medium text-ink">Start date</label>
                <input
                  id="ap-start"
                  type="date"
                  value={pStart}
                  onChange={(e) => setPStart(e.target.value)}
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {pErrors.start_date && <p className="mt-1 text-xs text-blocked">{pErrors.start_date}</p>}
              </div>
              <div>
                <label htmlFor="ap-end" className="block text-xs font-medium text-ink">End date</label>
                <input
                  id="ap-end"
                  type="date"
                  value={pEnd}
                  onChange={(e) => setPEnd(e.target.value)}
                  disabled={isLive && !canManage}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {pErrors.end_date && <p className="mt-1 text-xs text-blocked">{pErrors.end_date}</p>}
              </div>
            </div>

            {pErrors.form && <p role="alert" className="text-xs font-medium text-blocked">{pErrors.form}</p>}
            {pNotice && <p role="status" className="text-xs font-medium text-verified">{pNotice}</p>}

            <button
              type="submit"
              disabled={pSaving || (isLive && !canManage)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
            >
              {pSaving ? 'Saving…' : isLive ? 'Save academic period' : 'Validate period'}
            </button>
          </form>
        </section>
      </div>

      {/* Tables */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">School Years &amp; Configured Periods</h2>
        </div>

        {schoolYears.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">
            {isLive
              ? 'No school years added yet. Use the form above to add your first academic calendar.'
              : 'No database records shown while Supabase is disconnected.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Period</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Seq</th>
                  <th className="px-5 py-3">Date Range</th>
                  <th className="px-5 py-3">Lock State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {periodsForYear.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-5 text-sm text-ink-secondary">
                      No academic periods configured yet for the selected school year.
                    </td>
                  </tr>
                ) : (
                  periodsForYear.map((period) => (
                    <tr key={period.id}>
                      <td className="px-5 py-3 font-medium text-ink">
                        {period.label} <span className="font-mono text-xs text-ink-muted">({period.code})</span>
                      </td>
                      <td className="px-5 py-3 text-ink-secondary capitalize">{period.period_type}</td>
                      <td className="px-5 py-3 font-mono text-xs text-ink-muted tabular-nums">
                        {period.sequence_no}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-ink-secondary tabular-nums">
                        {period.start_date} – {period.end_date}
                      </td>
                      <td className="px-5 py-3 text-xs text-ink-secondary">
                        {period.is_locked ? 'Locked' : 'Open'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
