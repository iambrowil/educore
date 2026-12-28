import { PageContainer } from '../components/ui/PageContainer';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';

type Submission = {
  id: string;
  class_offering_id: string;
  original_file_name: string;
  extraction_status: string;
  review_status: string;
  extraction_summary: Record<string, unknown>;
  class_offering: {
    section: { name: string } | { name: string }[];
    learning_area: { title: string } | { title: string }[];
    academic_period: { label: string } | { label: string }[];
  } | null;
};

type EcrRow = {
  id: string;
  source_page: number;
  source_row_number: number;
  extracted_student_name: string;
  extracted_student_number: string | null;
  extracted_lrn: string | null;
  matched_student_id: string | null;
  match_status: string;
  quarterly_grades: Record<string, unknown>;
  final_grade: unknown;
  remark: string | null;
  confidence: number | null;
  source_evidence: Record<string, unknown>;
  reviewed_by: string | null;
  reviewed_at: string | null;
};

type RosterStudent = {
  student_id: string;
  student_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  suffix: string | null;
};

function one<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function displayName(student: RosterStudent): string {
  return [student.last_name + ',', student.first_name, student.middle_name, student.suffix].filter(Boolean).join(' ');
}

function gradeValue(text: string): unknown {
  if (!text.trim()) return null;
  try { return JSON.parse(text) as unknown; } catch { return text; }
}

export function TeacherEcrReviewPage() {
  const { activeMembership, hasPermission, session } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canReview = hasPermission('assessments.manage_assigned') || hasPermission('results.revise');
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [submissionId, setSubmissionId] = useState('');
  const [rows, setRows] = useState<EcrRow[]>([]);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [rowId, setRowId] = useState('');
  const [name, setName] = useState('');
  const [studentNumber, setStudentNumber] = useState('');
  const [lrn, setLrn] = useState('');
  const [matchedStudentId, setMatchedStudentId] = useState('');
  const [quarterlyGrades, setQuarterlyGrades] = useState('{}');
  const [finalGrade, setFinalGrade] = useState('');
  const [remark, setRemark] = useState('');
  const [reason, setReason] = useState('');
  const [exclude, setExclude] = useState(false);
  const [verifyReason, setVerifyReason] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [openingFile, setOpeningFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selected = submissions.find((item) => item.id === submissionId) ?? null;
  const currentRow = rows.find((item) => item.id === rowId) ?? null;

  const loadSubmissions = useCallback(async () => {
    if (!supabase || !schoolId || !canReview) {
      setSubmissions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: queryError } = await supabase.from('ecr_submissions')
      .select('id, class_offering_id, original_file_name, extraction_status, review_status, extraction_summary, class_offering:class_offerings!inner(section:sections!inner(name), learning_area:learning_areas!inner(title), academic_period:academic_periods!inner(label))')
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false });
    if (queryError) {
      setError('Could not load ECR submissions. Confirm migrations 0032–0038 and your subject access.');
      setSubmissions([]);
    } else {
      const next = (data ?? []) as unknown as Submission[];
      setSubmissions(next);
      setSubmissionId((current) => next.some((item) => item.id === current) ? current : next.find((item) => item.review_status === 'needs_review')?.id ?? next[0]?.id ?? '');
    setReplaceExisting(false);
    }
    setLoading(false);
  }, [schoolId, canReview]);

  const loadDetail = useCallback(async () => {
    if (!supabase || !schoolId || !submissionId) {
      setRows([]);
      setRoster([]);
      return;
    }
    const [rowResult, rosterResult] = await Promise.all([
      supabase.from('ecr_extracted_rows')
        .select('id, source_page, source_row_number, extracted_student_name, extracted_student_number, extracted_lrn, matched_student_id, match_status, quarterly_grades, final_grade, remark, confidence, source_evidence, reviewed_by, reviewed_at')
        .eq('school_id', schoolId)
        .eq('submission_id', submissionId)
        .order('source_page')
        .order('source_row_number'),
      supabase.rpc('get_ecr_review_roster', { p_submission_id: submissionId }),
    ]);
    if (rowResult.error || rosterResult.error) {
      setError('Could not load extracted rows or the enrolled roster.');
      setRows([]);
      setRoster([]);
    } else {
      setRows((rowResult.data ?? []) as unknown as EcrRow[]);
      setRoster((rosterResult.data ?? []) as RosterStudent[]);
      setRowId('');
    }
  }, [schoolId, submissionId]);

  useEffect(() => { void loadSubmissions(); }, [loadSubmissions]);
  useEffect(() => { void loadDetail(); }, [loadDetail]);

  const beginReview = (row: EcrRow) => {
    setRowId(row.id);
    setName(row.extracted_student_name);
    setStudentNumber(row.extracted_student_number ?? '');
    setLrn(row.extracted_lrn ?? '');
    setMatchedStudentId(row.matched_student_id ?? '');
    setQuarterlyGrades(JSON.stringify(row.quarterly_grades ?? {}, null, 2));
    setFinalGrade(row.final_grade === null || row.final_grade === undefined ? '' : JSON.stringify(row.final_grade));
    setRemark(row.remark ?? '');
    setReason('');
    setExclude(row.match_status === 'excluded');
    setError(null);
    setNotice(null);
  };

  const saveReview = async () => {
    if (!supabase || !currentRow || reason.trim().length < 5) return;
    let grades: unknown;
    try { grades = JSON.parse(quarterlyGrades || '{}'); } catch {
      setError('Quarterly grades must be valid JSON, such as {"Q1": 88}.');
      return;
    }
    if (!grades || typeof grades !== 'object' || Array.isArray(grades)) {
      setError('Quarterly grades must be a JSON object.');
      return;
    }
    setSaving(true);
    setError(null);
    const { error: saveError } = await supabase.rpc('review_ecr_extracted_row', {
      p_extracted_row_id: currentRow.id,
      p_student_name: name.trim(),
      p_student_number: studentNumber.trim() || null,
      p_lrn: lrn.trim() || null,
      p_matched_student_id: exclude ? null : matchedStudentId || null,
      p_quarterly_grades: grades,
      p_final_grade: gradeValue(finalGrade),
      p_remark: remark.trim() || null,
      p_reason: reason.trim(),
      p_exclude: exclude,
    });
    setSaving(false);
    if (saveError) {
      setError(saveError.message || 'The extraction row could not be saved.');
      return;
    }
    setNotice('Row review saved with an immutable audit entry.');
    setRowId('');
    await Promise.all([loadDetail(), loadSubmissions()]);
  };


  const openOriginalPdf = async () => {
    if (!selected || !session?.access_token) return;
    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      setError('Allow pop-ups to open the original ECR PDF.');
      return;
    }
    popup.opener = null;
    setOpeningFile(true);
    setError(null);
    try {
      const response = await fetch('/api/ecr/submissions/' + selected.id + '/file', {
        headers: { Authorization: 'Bearer ' + session.access_token },
      });
      const payload = await response.json() as { url?: string; error?: string };
      if (!response.ok || !payload.url) throw new Error(payload.error || 'The original PDF could not be opened.');
      popup.location.href = payload.url;
    } catch (error) {
      popup.close();
      setError(error instanceof Error ? error.message : 'The original PDF could not be opened.');
    } finally {
      setOpeningFile(false);
    }
  };

  const verify = async () => {
    if (!supabase || !selected || verifyReason.trim().length < 5) return;
    setVerifying(true);
    setError(null);
    const { data, error: verifyError } = await supabase.rpc('verify_ecr_submission', {
      p_submission_id: selected.id,
      p_reason: verifyReason.trim(),
      p_replace_existing: replaceExisting,
    });
    setVerifying(false);
    if (verifyError) {
      setError(verifyError.message || 'The ECR submission could not be verified.');
      return;
    }
    setNotice(String(data) + ' learner grade rows were verified. Missing roster learners remain visible as awaiting grades.');
    setVerifyReason('');
    setReplaceExisting(false);
    await Promise.all([loadDetail(), loadSubmissions()]);
  };

  if (!canReview) return <PageContainer><p className="text-sm text-ink-secondary">Your school role does not allow ECR review.</p></PageContainer>;

  const offering = one(selected?.class_offering);
  const section = one(offering?.section)?.name ?? 'Section';
  const subject = one(offering?.learning_area)?.title ?? 'Subject';
  const period = one(offering?.academic_period)?.label ?? 'Period';
  const summary = selected?.extraction_summary ?? {};
  const mismatch = (summary.metadata_mismatch ?? {}) as Record<string, unknown>;
  const mismatchNames = ['subject', 'section', 'gradingPeriod'].filter((key) => Boolean(mismatch[key]));
  const canVerify = selected?.extraction_status === 'extracted'
    && selected.review_status === 'needs_review'
    && rows.length > 0
    && rows.every((item) => item.reviewed_by && item.reviewed_at
      && ['matched', 'manually_matched', 'excluded'].includes(item.match_status))
    && (mismatchNames.length === 0 || hasPermission('results.revise'));

  return (
    <PageContainer>
      <PageHeader kicker="Subject teacher / administrator workspace" title="ECR extraction review"
        description="Review every extracted row against the enrolled roster and source evidence. No grade enters the central records until the submission is verified."
        action={<button type="button" onClick={() => { void loadSubmissions(); void loadDetail(); }} disabled={loading} className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm"><RefreshCw className="h-4 w-4" />Refresh</button>}
      />
      {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-line bg-surface p-3 text-sm text-ink-secondary">{notice}</div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(250px,0.8fr)_minmax(0,2fr)]">
        <aside className="min-w-0 space-y-2 rounded-xl border border-line bg-surface p-3">
          <h2 className="font-semibold">ECR submissions ({submissions.length})</h2>
          {loading ? <p className="p-3 text-sm text-ink-muted">Loading…</p> : submissions.length === 0 ? <p className="p-3 text-sm text-ink-muted">No ECR submissions found.</p> : submissions.map((item) => {
            const itemOffering = one(item.class_offering);
            const itemSection = one(itemOffering?.section)?.name ?? 'Section';
            const itemSubject = one(itemOffering?.learning_area)?.title ?? 'Subject';
            return <button key={item.id} type="button" onClick={() => { setSubmissionId(item.id); setRowId(''); setReplaceExisting(false); setVerifyReason(''); }} className={'w-full rounded-lg border p-3 text-left ' + (submissionId === item.id ? 'border-navy bg-canvas' : 'border-line hover:bg-canvas')}>
              <span className="block truncate text-sm font-semibold">{item.original_file_name}</span>
              <span className="mt-1 block text-xs text-ink-secondary">{itemSection} · {itemSubject}</span>
              <span className="mt-1 block text-xs capitalize text-ink-muted">{item.review_status} · {item.extraction_status}</span>
            </button>;
          })}
        </aside>

        <section className="min-w-0 space-y-4">
          {!selected ? <div className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-muted">Select a submission.</div> : <>
            <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><h2 className="break-all font-semibold">{selected.original_file_name}</h2><p className="text-sm text-ink-secondary">{section} · {subject} · {period}</p></div>
                <button type="button" onClick={() => void openOriginalPdf()} disabled={openingFile || !session?.access_token} className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-line px-3 text-xs font-semibold disabled:opacity-50"><FileText className="h-4 w-4" />{openingFile ? 'Opening…' : 'Open original PDF'}</button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
                <div><p className="text-ink-muted">Extracted rows</p><p className="mt-1 font-semibold">{String(summary.row_count ?? rows.length)}</p></div>
                <div><p className="text-ink-muted">Matched</p><p className="mt-1 font-semibold">{String(summary.matched_count ?? 0)}</p></div>
                <div><p className="text-ink-muted">Unresolved</p><p className="mt-1 font-semibold">{String(Number(summary.possible_match_count ?? 0) + Number(summary.unmatched_count ?? 0) + Number(summary.duplicate_count ?? 0))}</p></div>
                <div><p className="text-ink-muted">Missing from ECR</p><p className="mt-1 font-semibold">{String(summary.missing_roster_count ?? 0)}</p></div>
                <div><p className="text-ink-muted">Final grade missing</p><p className="mt-1 font-semibold">{String(summary.missing_final_grade_count ?? 0)}</p></div>
                <div><p className="text-ink-muted">No grade values</p><p className="mt-1 font-semibold">{String(summary.missing_grade_count ?? 0)}</p></div>
              </div>
              {mismatchNames.length > 0 && <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0" />Metadata mismatch: {mismatchNames.join(', ')}. Administrator verification is required.</div>}
              {Number(summary.low_confidence_count ?? 0) > 0 && <p className="text-xs text-amber-700">{String(summary.low_confidence_count)} row(s) have confidence below 85%.</p>}
            </div>

            <div className="space-y-2 rounded-xl border border-line bg-surface p-4">
              <h3 className="font-semibold">Extracted learner rows ({rows.length})</h3>
              {rows.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3">
                <div><p className="text-sm font-semibold">{row.extracted_student_name}</p><p className="mt-1 text-xs text-ink-secondary">Page {row.source_page} · Row {row.source_row_number} · {row.match_status}</p><p className="mt-1 text-xs text-ink-muted">{row.reviewed_at ? 'Reviewed' : 'Needs review'}{row.confidence !== null ? ' · ' + Math.round(row.confidence * 100) + '% confidence' : ''}</p></div>
                <button type="button" disabled={selected.review_status === 'verified' || selected.review_status === 'superseded'} onClick={() => beginReview(row)} className="min-h-[38px] rounded-md border border-line px-3 text-xs font-semibold disabled:opacity-50">{row.reviewed_at ? 'Edit review' : 'Review row'}</button>
              </div>)}
            </div>

            {currentRow && <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
              <h3 className="font-semibold">Review row · Page {currentRow.source_page}, row {currentRow.source_row_number}</h3>
              <div className="rounded-lg bg-canvas p-3 text-sm"><p className="text-xs font-semibold text-ink-muted">Source evidence</p><p className="mt-1 whitespace-pre-wrap">{String(currentRow.source_evidence.verbatim_row ?? 'No evidence returned.')}</p></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-ink-secondary">Learner name<input value={name} onChange={(event) => setName(event.target.value)} className="mt-1 min-h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-sm font-normal text-ink" /></label>
                <label className="text-xs font-semibold text-ink-secondary">Student number<input value={studentNumber} onChange={(event) => setStudentNumber(event.target.value)} className="mt-1 min-h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-sm font-normal text-ink" /></label>
                <label className="text-xs font-semibold text-ink-secondary">LRN (if printed)<input value={lrn} onChange={(event) => setLrn(event.target.value)} className="mt-1 min-h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-sm font-normal text-ink" /></label>
                <label className="text-xs font-semibold text-ink-secondary">Match to enrolled learner<select value={matchedStudentId} disabled={exclude} onChange={(event) => setMatchedStudentId(event.target.value)} className="mt-1 min-h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-sm font-normal text-ink"><option value="">Unmatched — do not promote</option>{roster.map((student) => <option key={student.student_id} value={student.student_id}>{displayName(student)} · {student.student_number}</option>)}</select></label>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={exclude} onChange={(event) => setExclude(event.target.checked)} />Exclude this row from grade promotion (reason required)</label>
              <label className="block text-xs font-semibold text-ink-secondary">Quarterly grades JSON<textarea value={quarterlyGrades} onChange={(event) => setQuarterlyGrades(event.target.value)} rows={4} className="mt-1 w-full rounded-md border border-line bg-canvas p-3 font-mono text-xs font-normal text-ink" /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-ink-secondary">Final grade<input value={finalGrade} onChange={(event) => setFinalGrade(event.target.value)} className="mt-1 min-h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-sm font-normal text-ink" placeholder='88 or "Very Satisfactory"' /></label>
                <label className="text-xs font-semibold text-ink-secondary">Remarks<input value={remark} onChange={(event) => setRemark(event.target.value)} className="mt-1 min-h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-sm font-normal text-ink" /></label>
              </div>
              <label className="block text-xs font-semibold text-ink-secondary">Reason for review<textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} minLength={5} maxLength={1000} className="mt-1 w-full rounded-md border border-line bg-canvas p-3 text-sm font-normal text-ink" placeholder="Explain what you checked or corrected…" /></label>
              <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void saveReview()} disabled={saving || reason.trim().length < 5 || !name.trim()} className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Saving…' : 'Save row review'}</button><button type="button" onClick={() => setRowId('')} className="min-h-[42px] rounded-md border border-line px-4 text-sm">Cancel</button></div>
            </section>}

            {selected.review_status === 'needs_review' && <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
              <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" />Verify reviewed submission</div>
              <p className="text-sm text-ink-secondary">Every extracted row must be reviewed, matched to a learner, or explicitly excluded. Missing roster learners remain visible as awaiting grades.</p>
              {hasPermission('results.revise') && <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <input type="checkbox" checked={replaceExisting} onChange={(event) => setReplaceExisting(event.target.checked)} className="mt-1" />
                <span><strong>Replace existing verified grades for this subject offering.</strong> This administrator-only action supersedes all current verified/corrected subject records for this offering and preserves their audit history. Use only for a complete replacement ECR.</span>
              </label>}
              <label className="block text-xs font-semibold text-ink-secondary">Verification reason<textarea value={verifyReason} onChange={(event) => setVerifyReason(event.target.value)} rows={2} minLength={5} maxLength={1000} className="mt-1 w-full rounded-md border border-line bg-canvas p-3 text-sm font-normal text-ink" /></label>
              <button type="button" onClick={() => void verify()} disabled={verifying || !canVerify || verifyReason.trim().length < 5} className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white disabled:opacity-50"><CheckCircle2 className="h-4 w-4" />{verifying ? 'Verifying…' : replaceExisting ? 'Verify and replace current grades' : 'Verify subject ECR'}</button>
              {!canVerify && <p className="text-xs text-ink-muted">Review and save every row before verification is enabled.</p>}
            </section>}
          </>}
        </section>
      </div>
    </PageContainer>
  );
}
