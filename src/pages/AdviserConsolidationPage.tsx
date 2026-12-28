import { PageContainer } from '../components/ui/PageContainer';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Flag, RefreshCw, Users } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';

interface ConsolidationOption {
  section_id: string;
  section_name: string;
  academic_period_id: string;
  period_label: string;
}

interface AdviserEcrFile {
  class_offering_id: string;
  subject_title: string;
  submission_id: string;
  original_file_name: string;
  review_status: string;
  extraction_status: string;
  verified_at: string | null;
}

interface ConsolidationRow {
  student_id: string;
  student_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  suffix: string | null;
  class_offering_id: string;
  subject_title: string;
  subject_enrollment_status: string;
  grade_record_id: string | null;
  quarterly_grades: Record<string, unknown> | null;
  final_grade: unknown;
  remark: string | null;
  record_status: 'verified' | 'corrected' | 'superseded' | null;
  grade_status: 'received' | 'missing' | 'missing_grade' | 'not_enrolled';
  verified_at: string | null;
}

function displayGrade(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') {
    const item = value as Record<string, unknown>;
    const candidate = item.value ?? item.grade ?? item.descriptor ?? item.label;
    return candidate === null || candidate === undefined ? '—' : String(candidate);
  }
  return String(value);
}

function learnerName(student: Pick<ConsolidationRow, 'first_name' | 'middle_name' | 'last_name' | 'suffix'>): string {
  return `${student.last_name}, ${student.first_name} ${student.middle_name ?? ''} ${student.suffix ?? ''}`.replace(/\s+/g, ' ').trim();
}

export function AdviserConsolidationPage() {
  const { activeMembership, hasPermission, session } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canRead = hasPermission('results.read_advisory')
    || hasPermission('results.read_school')
    || hasPermission('results.finalize');

  const [options, setOptions] = useState<ConsolidationOption[]>([]);
  const [rows, setRows] = useState<ConsolidationRow[]>([]);
  const [sourceFiles, setSourceFiles] = useState<AdviserEcrFile[]>([]);
  const [openingFileId, setOpeningFileId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadingRows, setLoadingRows] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState<ConsolidationRow | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);

  const loadOptions = useCallback(async () => {
    if (!supabase || !schoolId || !canRead) {
      setOptions([]);
      setLoadingOptions(false);
      return;
    }
    setLoadingOptions(true);
    setError(null);
    const { data, error: queryError } = await supabase.rpc(
      'get_adviser_ecr_consolidation_options',
      { p_school_id: schoolId },
    );
    if (queryError) {
      setOptions([]);
      setError('Could not load your section and grading-period choices. Confirm migrations 0032–0040 and your advisory access.');
    } else {
      const next = (data ?? []) as ConsolidationOption[];
      setOptions(next);
      if (next.length > 0) {
        const selectedSection = next.some((item) => item.section_id === sectionId)
          ? sectionId
          : next[0].section_id;
        const firstPeriodForSection = next.find((item) => item.section_id === selectedSection)?.academic_period_id ?? '';
        setSectionId(selectedSection);
        setPeriodId((current) => next.some((item) => item.section_id === selectedSection && item.academic_period_id === current)
          ? current
          : firstPeriodForSection);
      }
    }
    setLoadingOptions(false);
  }, [schoolId, canRead, sectionId]);

  const loadRows = useCallback(async () => {
    if (!supabase || !schoolId || !sectionId || !periodId || !canRead) {
      setRows([]);
      return;
    }
    setLoadingRows(true);
    setError(null);
    const { data, error: queryError } = await supabase.rpc(
      'get_adviser_ecr_consolidation',
      {
        p_school_id: schoolId,
        p_section_id: sectionId,
        p_academic_period_id: periodId,
      },
    );
    if (queryError) {
      setRows([]);
      setError('Could not load the complete roster and subject-grade matrix. Confirm migrations 0032–0040 and your access to this section.');
    } else {
      setRows((data ?? []) as ConsolidationRow[]);
    }
    setLoadingRows(false);
  }, [schoolId, sectionId, periodId, canRead]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);
  useEffect(() => { void loadRows(); }, [loadRows]);

  const sectionOptions = useMemo(() => {
    const map = new Map<string, string>();
    options.forEach((item) => map.set(item.section_id, item.section_name));
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [options]);

  const periodOptions = useMemo(() => {
    const map = new Map<string, string>();
    options.filter((item) => item.section_id === sectionId)
      .forEach((item) => map.set(item.academic_period_id, item.period_label));
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [options, sectionId]);

  const subjects = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((row) => map.set(row.class_offering_id, row.subject_title));
    return [...map.entries()];
  }, [rows]);

  const students = useMemo(() => {
    const map = new Map<string, ConsolidationRow>();
    rows.forEach((row) => {
      if (!map.has(row.student_id)) map.set(row.student_id, row);
    });
    return [...map.values()].sort((a, b) =>
      a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name),
    );
  }, [rows]);

  const rowByStudentOffering = useMemo(() => {
    const map = new Map<string, ConsolidationRow>();
    rows.forEach((row) => map.set(`${row.student_id}:${row.class_offering_id}`, row));
    return map;
  }, [rows]);


  const loadSourceFiles = useCallback(async () => {
    if (!supabase || !schoolId || !sectionId || !periodId || !canRead) {
      setSourceFiles([]);
      return;
    }
    const { data, error: fileError } = await supabase.rpc('get_adviser_ecr_submission_files', {
      p_school_id: schoolId,
      p_section_id: sectionId,
      p_academic_period_id: periodId,
    });
    if (fileError) {
      setSourceFiles([]);
      setError('Could not load subject ECR files for this section.');
    } else {
      setSourceFiles((data ?? []) as AdviserEcrFile[]);
    }
  }, [schoolId, sectionId, periodId, canRead]);

  const openSourcePdf = async (file: AdviserEcrFile) => {
    if (!session?.access_token) return;
    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      setError('Allow pop-ups to open the original ECR PDF.');
      return;
    }
    popup.opener = null;
    setOpeningFileId(file.submission_id);
    setError(null);
    try {
      const response = await fetch('/api/ecr/submissions/' + file.submission_id + '/file', {
        headers: { Authorization: 'Bearer ' + session.access_token },
      });
      const payload = await response.json() as { url?: string; error?: string };
      if (!response.ok || !payload.url) throw new Error(payload.error || 'The original ECR PDF could not be opened.');
      popup.location.href = payload.url;
    } catch (error) {
      popup.close();
      setError(error instanceof Error ? error.message : 'The original ECR PDF could not be opened.');
    } finally {
      setOpeningFileId('');
    }
  };

  useEffect(() => { void loadSourceFiles(); }, [loadSourceFiles]);

  const submitCorrectionRequest = async () => {
    if (!supabase || !correctionTarget?.grade_record_id || correctionReason.trim().length < 5) return;
    setRequestBusy(true);
    setRequestNotice(null);
    const { error: requestError } = await supabase.rpc('request_ecr_grade_correction', {
      p_grade_record_id: correctionTarget.grade_record_id,
      p_reason: correctionReason.trim(),
    });
    setRequestBusy(false);
    if (requestError) {
      setRequestNotice('The correction request could not be submitted. Refresh the record and confirm your advisory access.');
      return;
    }
    setRequestNotice('Correction request sent to the responsible subject teacher and school administrators.');
    setCorrectionTarget(null);
    setCorrectionReason('');
  };

  if (!canRead) {
    return <PageContainer><p className="text-sm text-ink-secondary">Your account does not have permission to view advisory consolidation.</p></PageContainer>;
  }

  return (
    <PageContainer>
      <PageHeader
        kicker="Adviser workspace"
        title="Live Summary of Grades"
        description="The enrolled section roster is shown even before subject grades arrive. This workspace is read-only for subject grades."
        action={(
          <button
            type="button"
            onClick={() => { void loadOptions(); void loadRows(); void loadSourceFiles(); }}
            disabled={loadingOptions || loadingRows}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loadingOptions || loadingRows ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      />

      {error && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>
        </div>
      )}

      <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-3">
        <label className="text-xs font-semibold text-ink-secondary">
          Advisory section
          <select
            value={sectionId}
            onChange={(event) => {
              const nextSection = event.target.value;
              setSectionId(nextSection);
              const nextPeriod = options.find((item) => item.section_id === nextSection)?.academic_period_id ?? '';
              setPeriodId(nextPeriod);
            }}
            className="mt-1 min-h-[44px] w-full rounded-md border border-line bg-canvas px-3 text-sm text-ink"
          >
            {sectionOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-ink-secondary">
          Grading period
          <select value={periodId} onChange={(event) => setPeriodId(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line bg-canvas px-3 text-sm text-ink">
            {periodOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <div className="flex items-end gap-2 text-sm text-ink-secondary">
          <Users className="h-4 w-4" />
          <span>{students.length} learners · {subjects.length} subject offerings</span>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-semibold">Subject ECR PDFs</h2><p className="mt-1 text-xs text-ink-secondary">Original and current subject ECR documents available for this section and grading period.</p></div>
          <span className="text-xs text-ink-muted">{sourceFiles.length} files</span>
        </div>
        {sourceFiles.length === 0 ? <p className="text-sm text-ink-muted">No subject ECR PDFs are available for this section and period yet.</p> : sourceFiles.map((file) => (
          <div key={file.submission_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3">
            <div className="min-w-0"><p className="text-sm font-semibold">{file.subject_title}</p><p className="mt-1 break-all text-xs text-ink-muted">{file.original_file_name} · {file.review_status.replace(/_/g, ' ')}</p></div>
            <button type="button" onClick={() => void openSourcePdf(file)} disabled={openingFileId === file.submission_id || !session?.access_token} className="min-h-[40px] rounded-md border border-line px-3 text-xs font-semibold disabled:opacity-50">
              {openingFileId === file.submission_id ? 'Opening…' : 'Open / download PDF'}
            </button>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
          <div>
            <h2 className="font-semibold">Consolidated subject grades</h2>
            <p className="mt-1 text-xs text-ink-secondary">Grades are teacher-computed source values. EduCore does not recalculate them.</p>
          </div>
          <span className="rounded-full border border-line bg-canvas px-3 py-1 text-xs text-ink-secondary">Live data</span>
        </div>
        {loadingOptions || loadingRows ? (
          <p className="p-6 text-sm text-ink-secondary">Loading roster and consolidated grades…</p>
        ) : options.length === 0 ? (
          <p className="p-6 text-sm text-ink-secondary">No advisory sections with active subject offerings are available.</p>
        ) : students.length === 0 ? (
          <p className="p-6 text-sm text-ink-secondary">No learners are enrolled in this section for the selected school year.</p>
        ) : (
          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead className="bg-canvas text-xs text-ink-secondary">
                <tr>
                  <th className="sticky left-0 bg-canvas px-3 py-3 font-semibold">Learner</th>
                  {subjects.map(([id, label]) => <th key={id} className="px-3 py-3 font-semibold">{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.student_id} className="border-t border-line">
                    <th scope="row" className="sticky left-0 bg-surface px-3 py-3 font-medium">
                      <span className="block">{learnerName(student)}</span>
                      <span className="mt-0.5 block text-xs font-normal text-ink-muted">{student.student_number}</span>
                    </th>
                    {subjects.map(([offeringId]) => {
                      const grade = rowByStudentOffering.get(`${student.student_id}:${offeringId}`);
                      if (!grade || grade.grade_status === 'not_enrolled') {
                        return <td key={offeringId} className="px-3 py-3 text-xs text-ink-muted">Not enrolled</td>;
                      }
                      if (grade.grade_status === 'missing') {
                        return <td key={offeringId} className="px-3 py-3 text-xs font-medium text-amber-700">Awaiting ECR</td>;
                      }
                      const quarterSummary = Object.entries(grade.quarterly_grades ?? {})
                        .map(([label, value]) => label + ': ' + displayGrade(value))
                        .join(' · ');
                      return (
                        <td key={offeringId} className="px-3 py-3 tabular-nums">
                          <span className="inline-flex items-center gap-2">
                            <span className="min-w-0">
                              <span className={grade.grade_status === 'missing_grade' ? 'block text-xs font-medium text-amber-700' : 'block'}>{grade.grade_status === 'missing_grade' ? 'Final grade missing' : displayGrade(grade.final_grade)}</span>
                              {quarterSummary && <span className="mt-1 block whitespace-normal text-[11px] text-ink-muted">{quarterSummary}</span>}
                            </span>
                            <button
                              type="button"
                              title="Request grade correction"
                              aria-label={`Request correction for ${learnerName(grade)}`}
                              onClick={() => { setCorrectionTarget(grade); setCorrectionReason(''); setRequestNotice(null); }}
                              className="rounded p-1 text-ink-muted hover:bg-canvas hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {correctionTarget && (
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4" aria-label="Request grade correction">
          <div className="flex items-center gap-2 text-sm font-semibold"><Flag className="h-4 w-4" /> Request a subject-grade correction</div>
          <p className="text-sm text-ink-secondary">{learnerName(correctionTarget)} · {correctionTarget.subject_title} · Current final grade: {displayGrade(correctionTarget.final_grade)}</p>
          <label className="block text-xs font-semibold text-ink-secondary">Reason for review
            <textarea value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} rows={3} minLength={5} maxLength={1000} className="mt-1 w-full rounded-md border border-line bg-canvas p-3 text-sm font-normal text-ink" placeholder="Describe the discrepancy you noticed…" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={requestBusy || correctionReason.trim().length < 5} onClick={() => void submitCorrectionRequest()} className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white disabled:opacity-50">
              <CheckCircle2 className="h-4 w-4" /> {requestBusy ? 'Sending…' : 'Send correction request'}
            </button>
            <button type="button" onClick={() => setCorrectionTarget(null)} className="min-h-[42px] rounded-md border border-line px-4 text-sm">Cancel</button>
          </div>
        </section>
      )}
      {requestNotice && <p role="status" className="rounded-md border border-line bg-surface p-3 text-sm text-ink-secondary">{requestNotice}</p>}

      <p className="text-xs leading-relaxed text-ink-muted">
        Advisers may view live and partial consolidation, download permitted records, and flag discrepancies. Only the responsible subject teacher or an authorized administrator may revise subject grades. Final approval and release remain administrator-controlled.
      </p>
    </PageContainer>
  );
}
