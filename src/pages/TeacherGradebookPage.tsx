import { PageContainer } from '../components/ui/PageContainer';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';
import type { GradingComponentDefinition, GradingConfigDefinition, CompetencyRating, ScoreStatus } from '../features/grading/calculationTypes';

interface Offering {
  id: string;
  academic_period_id: string;
  section_id: string;
  learning_area_id: string;
  status: string;
}
interface OfferingLabel {
  id: string;
  label: string;
}
interface Student {
  id: string;
  student_number: string;
  first_name: string;
  last_name: string;
}
interface AssessmentItem {
  id: string;
  item_code: string;
  title: string;
  component_key: string;
  assessment_mode: 'numerical' | 'descriptive' | 'rubric' | 'competency';
  max_score: number | null;
  rubric_criteria: Array<{ level_key: string; label: string; points: number; description?: string }>;
  competency_code: string | null;
  sequence_no: number;
}
interface SubmissionStatus {
  id: string;
  status: 'submitted' | 'returned' | 'approved' | 'published';
  review_note: string;
  submitted_at: string;
  reviewed_at: string | null;
}

interface ScoreDraft {
  status: ScoreStatus;
  numeric: string;
  descriptive: string;
  rubric: string;
  competency: CompetencyRating | '';
  remarks: string;
}
interface ConfigAssignment {
  config_version_id: string;
  status: string;
}
interface ConfigVersion {
  id: string;
  version_number: number;
  status: string;
  definition_json: GradingConfigDefinition;
}
const EMPTY_SCORE: ScoreDraft = { status: 'missing', numeric: '', descriptive: '', rubric: '', competency: '', remarks: '' };

export function TeacherGradebookPage() {
  const { activeMembership, hasPermission, session } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canManageScores = hasPermission('assessments.manage_assigned');
  const [offerings, setOfferings] = useState<Offering[]>([]);
  const [periods, setPeriods] = useState<OfferingLabel[]>([]);
  const [sections, setSections] = useState<OfferingLabel[]>([]);
  const [subjects, setSubjects] = useState<OfferingLabel[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedOfferingId, setSelectedOfferingId] = useState('');
  const [assignment, setAssignment] = useState<ConfigAssignment | null>(null);
  const [config, setConfig] = useState<ConfigVersion | null>(null);
  const [items, setItems] = useState<AssessmentItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState('');
  const [matrixScores, setMatrixScores] = useState<Record<string, Record<string, ScoreDraft>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newComponent, setNewComponent] = useState('');
  const [newMaxScore, setNewMaxScore] = useState('20');
  const [creatingItem, setCreatingItem] = useState(false);
  const [scoresDirty, setScoresDirty] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submissionStatus, setSubmissionStatus] = useState<SubmissionStatus | null>(null);
  const offeringRequestRef = useRef(0);
  const matrixRequestRef = useRef(0);

  const selectedOffering = offerings.find((offering) => offering.id === selectedOfferingId) ?? null;
  const selectedItem = items.find((item) => item.id === selectedItemId) ?? null;
  const components = config?.definition_json?.components ?? [];
  const activeComponent = components.find((component) => component.key === newComponent) ?? components[0] ?? null;

  const loadOfferings = useCallback(async () => {
    if (!supabase || !schoolId) {
      setOfferings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const [offeringRes, periodRes, sectionRes, subjectRes] = await Promise.all([
      supabase.from('class_offerings')
        .select('id, academic_period_id, section_id, learning_area_id, status')
        .eq('school_id', schoolId).eq('status', 'active'),
      supabase.from('academic_periods').select('id, label').eq('school_id', schoolId),
      supabase.from('sections').select('id, name').eq('school_id', schoolId),
      supabase.from('learning_areas').select('id, title').eq('school_id', schoolId),
    ]);
    if (offeringRes.error) {
      setError('Could not load your assigned classes. Confirm academic migrations and teacher assignment permissions.');
      setOfferings([]);
      setLoading(false);
      return;
    }
    const rows = (offeringRes.data ?? []) as Offering[];
    setOfferings(rows);
    setPeriods((periodRes.data ?? []).map((row) => ({ id: row.id, label: row.label })));
    setSections((sectionRes.data ?? []).map((row) => ({ id: row.id, label: row.name })));
    setSubjects((subjectRes.data ?? []).map((row) => ({ id: row.id, label: row.title })));
    setSelectedOfferingId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id ?? '');
    setLoading(false);
  }, [schoolId]);

  const loadOfferingData = useCallback(async () => {
    const requestId = ++offeringRequestRef.current;
    if (!supabase || !schoolId || !selectedOfferingId) {
      setStudents([]);
      setAssignment(null);
      setConfig(null);
      setItems([]);
      setSelectedItemId('');
      setMatrixScores({});
      setScoresDirty(false);
      return;
    }
    setError(null);
    setNotice(null);
    const [enrollmentRes, assignmentRes, itemRes] = await Promise.all([
      supabase.from('student_subject_enrollments')
        .select('student_id')
        .eq('school_id', schoolId)
        .eq('class_offering_id', selectedOfferingId)
        .eq('enrollment_status', 'enrolled'),
      supabase.from('configuration_assignments')
        .select('config_version_id, status')
        .eq('school_id', schoolId)
        .eq('class_offering_id', selectedOfferingId)
        .eq('status', 'active')
        .maybeSingle(),
      supabase.from('assessment_items')
        .select('id, item_code, title, component_key, assessment_mode, max_score, rubric_criteria, competency_code, sequence_no')
        .eq('school_id', schoolId)
        .eq('class_offering_id', selectedOfferingId)
        .eq('is_archived', false)
        .order('sequence_no', { ascending: true }),
    ]);
    if (requestId !== offeringRequestRef.current) return;
    if (enrollmentRes.error || assignmentRes.error || itemRes.error) {
      setError('Could not load the class roster, grading setup, or assessments. Check your assigned-offering access.');
      return;
    }
    const studentIds = [...new Set((enrollmentRes.data ?? []).map((row) => row.student_id))];
    const studentRes = studentIds.length
      ? await supabase.from('student_profiles')
          .select('id, student_number, first_name, last_name')
          .eq('school_id', schoolId).in('id', studentIds).eq('status', 'active')
          .order('last_name', { ascending: true })
      : { data: [], error: null };
    if (requestId !== offeringRequestRef.current) return;
    if (studentRes.error) {
      setError('Could not load learner names for this class.');
      return;
    }
    setStudents((studentRes.data ?? []) as Student[]);
    setItems((itemRes.data ?? []) as AssessmentItem[]);
    setSelectedItemId((current) => (itemRes.data ?? []).some((item) => item.id === current) ? current : itemRes.data?.[0]?.id ?? '');
    const nextAssignment = assignmentRes.data as ConfigAssignment | null;
    setAssignment(nextAssignment);
    if (nextAssignment?.config_version_id) {
      const configRes = await supabase.from('grading_configuration_versions')
        .select('id, version_number, status, definition_json')
        .eq('school_id', schoolId).eq('id', nextAssignment.config_version_id).maybeSingle();
      if (requestId !== offeringRequestRef.current) return;
      if (configRes.error || !configRes.data || configRes.data.status !== 'published') {
        setConfig(null);
        setError('The assigned grading configuration is unavailable or is no longer published. Ask an administrator to review the assignment.');
      } else {
        setConfig(configRes.data as ConfigVersion);
      }
    } else {
      setConfig(null);
    }
  }, [schoolId, selectedOfferingId]);


  useEffect(() => { void loadOfferings(); }, [loadOfferings]);
  useEffect(() => { void loadOfferingData(); }, [loadOfferingData]);

  useEffect(() => {
    let active = true;
    const loadSubmissionStatus = async () => {
      if (!supabase || !schoolId || !selectedOfferingId) {
        setSubmissionStatus(null);
        return;
      }
      const { data, error: statusError } = await supabase.from('grade_submission_batches')
        .select('id, status, review_note, submitted_at, reviewed_at')
        .eq('school_id', schoolId)
        .eq('class_offering_id', selectedOfferingId)
        .order('submitted_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!active) return;
      if (statusError) {
        setSubmissionStatus(null);
        return;
      }
      setSubmissionStatus(data as SubmissionStatus | null);
    };
    void loadSubmissionStatus();
    return () => { active = false; };
  }, [schoolId, selectedOfferingId, notice]);

  const loadMatrixScores = useCallback(async () => {
    const requestId = ++matrixRequestRef.current;
    if (!supabase || !schoolId || items.length === 0) {
      setMatrixScores({});
      return;
    }
    const itemIds = items.map((item) => item.id);
    const { data, error: matrixError } = await supabase.from('assessment_scores')
      .select('assessment_item_id, student_id, score_status, numeric_score, descriptive_value, rubric_levels_json, competency_rating, remarks')
      .eq('school_id', schoolId).in('assessment_item_id', itemIds);
    if (requestId !== matrixRequestRef.current) return;
    if (matrixError) {
      setError('Could not load the full class assessment grid.');
      return;
    }
    const next: Record<string, Record<string, ScoreDraft>> = {};
    for (const row of data ?? []) {
      const rubric = row.rubric_levels_json && typeof row.rubric_levels_json === 'object'
        ? String((row.rubric_levels_json as Record<string, unknown>).level_key ?? '')
        : '';
      next[row.assessment_item_id] ??= {};
      next[row.assessment_item_id][row.student_id] = {
        status: row.score_status as ScoreStatus,
        numeric: row.numeric_score === null ? '' : String(row.numeric_score),
        descriptive: row.descriptive_value ?? '',
        rubric,
        competency: (row.competency_rating ?? '') as CompetencyRating | '',
        remarks: row.remarks ?? '',
      };
    }
    setMatrixScores(next);
  }, [schoolId, items]);

  useEffect(() => { void loadMatrixScores(); }, [loadMatrixScores]);

  const updateScore = (itemId: string, studentId: string, patch: Partial<ScoreDraft>) => {
    setScoresDirty(true);
    setMatrixScores((current) => ({
      ...current,
      [itemId]: {
        ...(current[itemId] ?? {}),
        [studentId]: { ...(current[itemId]?.[studentId] ?? EMPTY_SCORE), ...patch },
      },
    }));
  };

  const handleCreateAssessment = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !schoolId || !selectedOffering || !assignment || !config || !activeComponent || !canManageScores) return;
    const title = newTitle.trim();
    if (title.length < 2) {
      setError('Assessment title must contain at least two characters.');
      return;
    }
    const numericMax = activeComponent.assessment_mode === 'numerical'
      ? Number(newMaxScore)
      : activeComponent.assessment_mode === 'rubric'
        ? (activeComponent.rubric_levels ?? []).reduce((sum, level) => sum + level.points, 0)
        : null;
    if (activeComponent.assessment_mode === 'numerical' && (numericMax === null || !Number.isFinite(numericMax) || numericMax <= 0)) {
      setError('Enter a valid maximum score greater than zero.');
      return;
    }
    setCreatingItem(true);
    setError(null);
    const itemCode = `A-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const { data, error: insertError } = await supabase.from('assessment_items').insert({
      school_id: schoolId,
      class_offering_id: selectedOffering.id,
      config_version_id: config.id,
      component_key: activeComponent.key,
      item_code: itemCode,
      title,
      assessment_mode: activeComponent.assessment_mode,
      max_score: numericMax,
      rubric_criteria: activeComponent.rubric_levels ?? [],
      competency_code: activeComponent.competency_codes?.[0] ?? null,
      sequence_no: items.length + 1,
      created_by: session?.user.id ?? null,
    }).select('id, item_code, title, component_key, assessment_mode, max_score, rubric_criteria, competency_code, sequence_no').single();
    setCreatingItem(false);
    if (insertError || !data) {
      setError('Assessment could not be created. Verify that this published configuration is assigned and you have permission to manage assessments.');
      return;
    }
    setItems((current) => [...current, data as AssessmentItem]);
    setSelectedItemId(data.id);
    setNewTitle('');
    setNotice('Assessment created and pinned to the published grading configuration version.');
  };

  const handleSaveScores = async () => {
    if (!supabase || !schoolId || items.length === 0 || !canManageScores) return;
    if (students.length === 0) {
      setNotice('There are no enrolled learners to save.');
      return;
    }
    setSaving(true);
    setError(null);
    const rows = items.flatMap((item) => students.map((student) => {
      const draft = matrixScores[item.id]?.[student.id] ?? EMPTY_SCORE;
      const isRecorded = draft.status === 'recorded';
      const numeric = item.assessment_mode === 'numerical' && isRecorded && draft.numeric.trim() !== ''
        ? Number(draft.numeric)
        : null;
      return {
        school_id: schoolId,
        assessment_item_id: item.id,
        student_id: student.id,
        score_status: draft.status,
        numeric_score: numeric,
        descriptive_value: item.assessment_mode === 'descriptive' && isRecorded ? draft.descriptive.trim() || null : null,
        rubric_levels_json: item.assessment_mode === 'rubric' && isRecorded && draft.rubric
          ? { level_key: draft.rubric }
          : null,
        competency_rating: item.assessment_mode === 'competency' && isRecorded && draft.competency
          ? draft.competency
          : null,
        remarks: draft.remarks.trim(),
        entered_by: session?.user.id ?? null,
      };
    }));
    const invalidNumeric = rows.some((row) => {
      const item = items.find((candidate) => candidate.id === row.assessment_item_id);
      return row.score_status === 'recorded' && item?.assessment_mode === 'numerical' &&
        (row.numeric_score === null || !Number.isFinite(row.numeric_score) || row.numeric_score < 0 ||
         (item.max_score !== null && row.numeric_score > item.max_score));
    });
    if (invalidNumeric) {
      const invalidItem = rows.find((row) => {
        const item = items.find((candidate) => candidate.id === row.assessment_item_id);
        return row.score_status === 'recorded' && item?.assessment_mode === 'numerical' &&
          (row.numeric_score === null || !Number.isFinite(row.numeric_score) || row.numeric_score < 0 ||
           (item.max_score !== null && row.numeric_score > item.max_score));
      });
      const invalidAssessment = items.find((item) => item.id === invalidItem?.assessment_item_id);
      setError(`Check recorded scores for ${invalidAssessment?.title ?? 'the numerical assessment'}; enter a value from 0 to ${invalidAssessment?.max_score ?? 'the allowed maximum'} or mark the learner missing/excused/exempt.`);
      setSaving(false);
      return;
    }
    if (rows.length === 0) {
      setSaving(false);
      setNotice('There are no assessment cells to save.');
      return;
    }
    const { error: saveError } = await supabase.from('assessment_scores').upsert(rows, {
      onConflict: 'school_id,assessment_item_id,student_id',
    });
    setSaving(false);
    if (saveError) {
      setError('Scores were not saved. Check your class assignment, assessment permissions, and score limits.');
      return;
    }
    setScoresDirty(false);
    setNotice(`Saved ${rows.length} assessment cells across ${items.length} assessment(s).`);
  };

  const handleCalculateAndSubmit = async () => {
    if (!selectedOffering || !schoolId || !session?.access_token || !canManageScores) {
      setError('A valid signed-in school session is required to submit grades.');
      return;
    }
    if (submissionStatus && ['submitted', 'approved', 'published'].includes(submissionStatus.status)) {
      setError('This class record has already been submitted or finalized. Wait for administrator review or start a new academic period.');
      return;
    }
    if (scoresDirty) {
      setError('Save your current assessment edits before calculating and submitting the class record.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch('/api/teacher/gradebook/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + session.access_token,
          'X-EduCore-School-Id': schoolId,
        },
        body: JSON.stringify({ classOfferingId: selectedOffering.id }),
      });
      const payload = await response.json() as { ok?: boolean; batchId?: string; learnerCount?: number; error?: string };
      if (!response.ok || !payload.ok || !payload.batchId) {
        setError(payload.error ?? 'The class record could not be submitted. Verify the saved evidence, class assignment, and server configuration.');
        return;
      }
      setNotice('Calculated and submitted ' + (payload.learnerCount ?? students.length) +
        ' learner result(s) for independent administrator review. Submission reference: ' + payload.batchId);
      setSubmissionStatus({
        id: payload.batchId,
        status: 'submitted',
        review_note: '',
        submitted_at: new Date().toISOString(),
        reviewed_at: null,
      });
    } catch {
      setError('The trusted grade submission service could not be reached. Your saved assessment evidence remains unchanged.');
    } finally {
      setSubmitting(false);
    }
  };

  const offeringLabel = (offering: Offering) => {
    const subject = subjects.find((item) => item.id === offering.learning_area_id)?.label ?? 'Subject';
    const section = sections.find((item) => item.id === offering.section_id)?.label ?? 'Section';
    const period = periods.find((item) => item.id === offering.academic_period_id)?.label ?? 'Period';
    return `${section} · ${subject} · ${period}`;
  };

  const componentOptions = useMemo(() => components, [components]);
  const [learnerSearch, setLearnerSearch] = useState('');
  const visibleStudents = useMemo(() => {
    const query = learnerSearch.trim().toLocaleLowerCase();
    if (!query) return students;
    return students.filter((student) =>
      `${student.first_name} ${student.last_name} ${student.student_number}`.toLocaleLowerCase().includes(query),
    );
  }, [students, learnerSearch]);
  const scoreProgress = useMemo(() => {
    const selectedScores = selectedItem ? matrixScores[selectedItem.id] ?? {} : {};
    const recorded = students.filter((student) => (selectedScores[student.id] ?? EMPTY_SCORE).status === 'recorded').length;
    const excused = students.filter((student) => (selectedScores[student.id] ?? EMPTY_SCORE).status === 'excused').length;
    const exempt = students.filter((student) => (selectedScores[student.id] ?? EMPTY_SCORE).status === 'exempt').length;
    const missing = students.length - recorded - excused - exempt;
    return { recorded, excused, exempt, missing, total: students.length };
  }, [students, matrixScores, selectedItem]);
  const submissionAudit = useMemo(() => {
    let recorded = 0, missing = 0, excused = 0, exempt = 0;
    const issues: Array<{ learner: string; assessment: string; reason: string }> = [];
    for (const item of items) for (const student of students) {
      const draft = matrixScores[item.id]?.[student.id] ?? EMPTY_SCORE;
      const learner = student.last_name + ', ' + student.first_name;
      if (draft.status === 'missing') missing += 1;
      if (draft.status === 'excused') excused += 1;
      if (draft.status === 'exempt') exempt += 1;
      if (draft.status !== 'recorded') continue;
      recorded += 1;
      let reason = '';
      if (item.assessment_mode === 'numerical') {
        const value = draft.numeric.trim() === '' ? Number.NaN : Number(draft.numeric);
        if (!Number.isFinite(value)) reason = 'Enter a numerical score or change the status.';
        else if (value < 0 || (item.max_score !== null && value > item.max_score)) reason = 'Score is outside the allowed range.';
      } else if (item.assessment_mode === 'descriptive' && !draft.descriptive.trim()) reason = 'Add descriptive evidence or change the status.';
      else if (item.assessment_mode === 'rubric' && !(item.rubric_criteria ?? []).some((level) => level.level_key === draft.rubric)) reason = 'Choose a valid rubric level or change the status.';
      else if (item.assessment_mode === 'competency' && !draft.competency) reason = 'Choose a competency rating or change the status.';
      if (reason) issues.push({ learner, assessment: item.title, reason });
    }
    return { recorded, missing, excused, exempt, total: students.length * items.length, issues };
  }, [items, students, matrixScores]);

  return (
    <PageContainer>
      <PageHeader
        kicker="Teacher Workspace"
        title="Class Gradebook"
        description="Enter assessment evidence for your assigned class offerings. Learners and grading setups are loaded from school records and protected by database policies."
      />
      {!schoolId && <section className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-secondary">Sign in with an active school membership to access your assigned classes.</section>}
      {schoolId && !canManageScores && <section className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-secondary">Your account can view authorized class records, but score entry requires the <code>assessments.manage_assigned</code> permission.</section>}
      {error && <div role="alert" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-blocked">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-verified">{notice}</div>}
      {submissionStatus && (
        <div className="rounded-lg border border-line bg-surface-muted px-4 py-3 text-sm">
          <p className="font-semibold text-ink">
            {submissionStatus.status === 'submitted' ? 'Submitted · awaiting administrator review'
              : submissionStatus.status === 'returned' ? 'Returned · corrections required'
              : submissionStatus.status === 'approved' ? 'Approved · awaiting official publication'
              : 'Published · official report snapshots created'}
          </p>
          {submissionStatus.status === 'returned' && submissionStatus.review_note && (
            <p className="mt-1 text-ink-secondary">Administrator note: {submissionStatus.review_note}</p>
          )}
          {submissionStatus.reviewed_at && (
            <p className="mt-1 text-xs text-ink-muted">Reviewed {new Date(submissionStatus.reviewed_at).toLocaleString()}</p>
          )}
        </div>
      )}

      {loading ? <p className="text-sm text-ink-muted">Loading assigned classes…</p> : null}
      {schoolId && !loading && offerings.length === 0 && <section className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-secondary">No active class offerings are visible to your account. Ask an administrator to assign you to a section and subject for the current academic period.</section>}
      {offerings.length > 0 && (
        <>
          <section className="rounded-lg border border-line bg-surface p-5">
            <label htmlFor="teacher-offering" className="block text-xs font-semibold text-ink">Class offering</label>
            <select id="teacher-offering" value={selectedOfferingId} disabled={scoresDirty} onChange={(event) => setSelectedOfferingId(event.target.value)} className="mt-2 min-h-[46px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink">
              {offerings.map((offering) => <option key={offering.id} value={offering.id}>{offeringLabel(offering)}</option>)}
            </select>
            <p className="mt-2 text-xs text-ink-muted">{students.length} enrolled learner(s) · {items.length} assessment(s) · {config ? `Grading configuration v${config.version_number}` : 'No published grading configuration assigned'}</p>
          </section>

          {canManageScores && config && (
            <section className="rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold text-ink">Create assessment</h2>
              <p className="mt-1 text-xs text-ink-muted">New assessments inherit a component from the administrator-approved configuration assigned to this class.</p>
              <form onSubmit={handleCreateAssessment} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_140px_auto]">
                <label className="text-xs font-medium text-ink">Assessment title
                  <input required minLength={2} maxLength={140} value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="e.g. Quiz 1" className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-medium text-ink">Grading component
                  <select value={newComponent || activeComponent?.key || ''} onChange={(event) => setNewComponent(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
                    {componentOptions.map((component) => <option key={component.key} value={component.key}>{component.label} · {component.assessment_mode}</option>)}
                  </select>
                </label>
                {activeComponent?.assessment_mode === 'numerical' ? (
                  <label className="text-xs font-medium text-ink">Maximum score
                    <input required type="number" min="0.01" step="0.01" value={newMaxScore} onChange={(event) => setNewMaxScore(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
                  </label>
                ) : <div className="flex items-end text-xs text-ink-muted">{activeComponent?.assessment_mode === 'rubric' ? 'Rubric levels from approved setup' : activeComponent?.assessment_mode === 'competency' ? 'Competency-based evidence' : 'Descriptive evidence'}</div>}
                <div className="flex items-end"><button type="submit" disabled={creatingItem || scoresDirty || !components.length} className="min-h-[44px] w-full rounded-md bg-navy px-4 text-sm font-medium text-white disabled:opacity-60">{creatingItem ? 'Creating…' : 'Add assessment'}</button></div>
              </form>
            </section>
          )}

          <section className="rounded-lg border border-line bg-surface p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-[220px] flex-1">
                <label htmlFor="teacher-assessment" className="block text-xs font-semibold text-ink">Assessment to record</label>
                <select id="teacher-assessment" value={selectedItemId} disabled={scoresDirty} onChange={(event) => setSelectedItemId(event.target.value)} className="mt-2 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink">
                  {items.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.assessment_mode}</option>)}
                </select>
              </div>
              {canManageScores && selectedItem && <button type="button" onClick={() => void handleSaveScores()} disabled={saving || students.length === 0 || !scoresDirty} className="min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-60">{saving ? 'Saving scores…' : scoresDirty ? 'Save changes' : 'All changes saved'}</button>}
              {canManageScores && config && selectedOffering && <button type="button" onClick={() => void handleCalculateAndSubmit()} disabled={submitting || saving || scoresDirty || students.length === 0 || items.length === 0 || submissionAudit.issues.length > 0 || (submissionStatus !== null && ['submitted', 'approved', 'published'].includes(submissionStatus.status))} className="min-h-[44px] rounded-md border border-line-strong bg-surface px-5 text-sm font-medium text-ink disabled:opacity-60">{submitting ? 'Calculating & submitting…' : 'Calculate & submit for review'}</button>}
            </div>
            {selectedItem && (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md bg-surface-muted px-3 py-2"><p className="text-[11px] text-ink-muted">Recorded</p><p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{scoreProgress.recorded}<span className="ml-1 text-xs font-normal text-ink-muted">/ {scoreProgress.total}</span></p></div>
                <div className="rounded-md bg-surface-muted px-3 py-2"><p className="text-[11px] text-ink-muted">Missing / not entered</p><p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{scoreProgress.missing}</p></div>
                <div className="rounded-md bg-surface-muted px-3 py-2"><p className="text-[11px] text-ink-muted">Excused</p><p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{scoreProgress.excused}</p></div>
                <div className="rounded-md bg-surface-muted px-3 py-2"><p className="text-[11px] text-ink-muted">Exempt</p><p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{scoreProgress.exempt}</p></div>
              </div>
            )}
            {canManageScores && items.length > 0 && (
              <section aria-label="Submission readiness summary" className="mt-5 rounded-lg border border-line bg-surface-muted p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="text-sm font-semibold text-ink">ECR pre-submission check</h3><p className="mt-1 text-xs text-ink-muted">A quick audit before the server performs its authoritative calculation.</p></div>
                  <span className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink">{submissionAudit.total ? Math.round(((submissionAudit.total - submissionAudit.missing) / submissionAudit.total) * 100) : 0}% accounted</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-md bg-surface px-3 py-2"><p className="text-[11px] text-ink-muted">Recorded</p><p className="text-lg font-semibold tabular-nums text-ink">{submissionAudit.recorded}</p></div>
                  <div className="rounded-md bg-surface px-3 py-2"><p className="text-[11px] text-ink-muted">Missing</p><p className="text-lg font-semibold tabular-nums text-ink">{submissionAudit.missing}</p></div>
                  <div className="rounded-md bg-surface px-3 py-2"><p className="text-[11px] text-ink-muted">Excused</p><p className="text-lg font-semibold tabular-nums text-ink">{submissionAudit.excused}</p></div>
                  <div className="rounded-md bg-surface px-3 py-2"><p className="text-[11px] text-ink-muted">Exempt</p><p className="text-lg font-semibold tabular-nums text-ink">{submissionAudit.exempt}</p></div>
                </div>
                {submissionAudit.issues.length > 0 ? <div className="mt-3 rounded-md border border-blocked/30 bg-surface p-3"><p className="text-xs font-semibold text-blocked">{submissionAudit.issues.length} recorded cell(s) need correction</p><ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-ink-secondary">{submissionAudit.issues.slice(0, 12).map((issue, index) => <li key={index}><span className="font-medium text-ink">{issue.learner} · {issue.assessment}:</span> {issue.reason}</li>)}</ul>{submissionAudit.issues.length > 12 && <p className="mt-2 text-xs text-ink-muted">And {submissionAudit.issues.length - 12} more issue(s).</p>}</div> : <p className="mt-3 text-xs text-verified">No malformed recorded entries detected. The server still enforces roster completeness, grading rules, and permissions.</p>}
                {submissionAudit.missing > 0 && <p className="mt-2 text-xs text-ink-muted">Missing cells remain visible for review. The approved grading policy and server-side calculation determine whether submission is allowed.</p>}
              </section>
            )}
            {selectedItem && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <label htmlFor="gradebook-learner-search" className="min-w-[220px] flex-1 text-xs font-medium text-ink-secondary">
                  Find a learner
                  <input id="gradebook-learner-search" type="search" value={learnerSearch} onChange={(event) => setLearnerSearch(event.target.value)} placeholder="Search name or student number…" className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink" />
                </label>
                <p className="text-xs text-ink-muted">{visibleStudents.length} of {students.length} learners shown{scoresDirty ? ' · Unsaved changes' : ''}</p>
              </div>
            )}
            {!assignment && <p className="mt-4 rounded-md border border-line bg-surface-muted p-3 text-sm text-ink-secondary">No published grading configuration is assigned to this offering. Ask the administrator to assign an approved version before creating assessments.</p>}
            {items.length === 0 && assignment && <p className="mt-4 text-sm text-ink-muted">No assessments yet. Create the first assessment above.</p>}
            {items.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-md border border-line">
                <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left text-sm">
                  <thead>
                    <tr className="bg-surface-muted text-xs text-ink-muted">
                      <th className="sticky left-0 z-30 border-b border-r border-line bg-surface-muted px-3 py-3">Learner</th>
                      {items.map((item) => { const itemScores = matrixScores[item.id] ?? {}; const recordedCount = students.filter((student) => (itemScores[student.id] ?? EMPTY_SCORE).status === 'recorded').length; const accountedCount = students.filter((student) => (itemScores[student.id] ?? EMPTY_SCORE).status !== 'missing').length; return <th key={item.id} className="min-w-[210px] border-b border-line px-3 py-3 align-top"><div className="font-semibold text-ink">{item.title}</div><div className="mt-1 font-normal">{item.component_key} · {item.assessment_mode}{item.max_score !== null ? ` · / ${item.max_score}` : ''}</div><div className="mt-2 text-[11px] font-medium text-ink-secondary">{recordedCount}/{students.length} recorded · {accountedCount}/{students.length} accounted</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-verified" style={{ width: `${students.length ? (accountedCount / students.length) * 100 : 0}%` }} /></div></th>; })}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleStudents.map((student) => (
                      <tr key={student.id} className="align-top even:bg-surface-muted/35">
                        <th scope="row" className="sticky left-0 z-20 min-w-[180px] border-b border-r border-line bg-surface px-3 py-3 text-left"><div className="font-medium text-ink">{student.last_name}, {student.first_name}</div><div className="font-mono text-xs font-normal text-ink-muted">{student.student_number}</div></th>
                        {items.map((item) => {
                          const draft = matrixScores[item.id]?.[student.id] ?? EMPTY_SCORE;
                          const rubricLevels = item.rubric_criteria ?? [];
                          return <td key={item.id} className="border-b border-line px-3 py-3">
                            {item.assessment_mode === 'numerical' && <input aria-label={`${item.title} score for ${student.first_name} ${student.last_name}`} type="number" min="0" max={item.max_score ?? undefined} step="0.01" value={draft.numeric} onChange={(event) => updateScore(item.id, student.id, { numeric: event.target.value, status: 'recorded' })} disabled={!canManageScores} className="min-h-[40px] w-28 rounded-md border border-line-strong bg-surface px-2 text-sm disabled:opacity-60" placeholder={item.max_score ? `/ ${item.max_score}` : 'Score'} />}
                            {item.assessment_mode === 'descriptive' && <textarea aria-label={`${item.title} evidence for ${student.first_name} ${student.last_name}`} value={draft.descriptive} onChange={(event) => updateScore(item.id, student.id, { descriptive: event.target.value, status: 'recorded' })} disabled={!canManageScores} rows={2} className="min-h-[44px] w-44 rounded-md border border-line-strong bg-surface p-2 text-sm disabled:opacity-60" placeholder="Evidence…" />}
                            {item.assessment_mode === 'rubric' && <select aria-label={`${item.title} rubric level for ${student.first_name} ${student.last_name}`} value={draft.rubric} onChange={(event) => updateScore(item.id, student.id, { rubric: event.target.value, status: 'recorded' })} disabled={!canManageScores} className="min-h-[40px] w-40 rounded-md border border-line-strong bg-surface px-2 text-xs disabled:opacity-60"><option value="">Choose level</option>{rubricLevels.map((level) => <option key={level.level_key} value={level.level_key}>{level.label} · {level.points}</option>)}</select>}
                            {item.assessment_mode === 'competency' && <select aria-label={`${item.title} competency for ${student.first_name} ${student.last_name}`} value={draft.competency} onChange={(event) => updateScore(item.id, student.id, { competency: event.target.value as CompetencyRating, status: 'recorded' })} disabled={!canManageScores} className="min-h-[40px] w-40 rounded-md border border-line-strong bg-surface px-2 text-xs disabled:opacity-60"><option value="">Choose rating</option>{(['beginning','developing','proficient','advanced','not_observed'] as CompetencyRating[]).map((rating) => <option key={rating} value={rating}>{rating.replace('_',' ')}</option>)}</select>}
                            <select aria-label={`${item.title} status for ${student.first_name} ${student.last_name}`} value={draft.status} onChange={(event) => updateScore(item.id, student.id, { status: event.target.value as ScoreStatus })} disabled={!canManageScores} className="mt-2 min-h-[34px] w-full rounded-md border border-line bg-surface px-2 text-xs disabled:opacity-60"><option value="recorded">Recorded</option><option value="missing">Missing</option><option value="excused">Excused</option><option value="exempt">Exempt</option></select>
                            <input aria-label={`${item.title} remarks for ${student.first_name} ${student.last_name}`} value={draft.remarks} onChange={(event) => updateScore(item.id, student.id, { remarks: event.target.value })} disabled={!canManageScores} maxLength={1000} className="mt-2 min-h-[34px] w-full rounded-md border border-line bg-surface px-2 text-xs disabled:opacity-60" placeholder="Remarks (optional)" />
                          </td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {visibleStudents.length === 0 && <p className="p-4 text-sm text-ink-muted">No learners match your search.</p>}
              </div>
            )}
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">Save every assessment first, then calculate and submit the class record. The grading engine uses the assigned published configuration; an authorized administrator must independently review and approve it before results are finalized.</p>
          </section>
        </>
      )}
    </PageContainer>
  );
}
