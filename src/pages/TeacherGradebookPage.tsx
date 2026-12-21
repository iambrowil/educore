import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';
import { calculateLearnerResult, ENGINE_VERSION } from '../features/grading/calculationEngine';
import type { AssessmentItemInput, LearnerScoreInput, GradingComponentDefinition, GradingConfigDefinition, CompetencyRating, ScoreStatus } from '../features/grading/calculationTypes';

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
  const [scores, setScores] = useState<Record<string, ScoreDraft>>({});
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
    if (!supabase || !schoolId || !selectedOfferingId) {
      setStudents([]);
      setAssignment(null);
      setConfig(null);
      setItems([]);
      setSelectedItemId('');
      setScores({});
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

  const loadScores = useCallback(async () => {
    if (!supabase || !schoolId || !selectedItemId) {
      setScores({});
      return;
    }
    const { data, error: scoreError } = await supabase.from('assessment_scores')
      .select('student_id, score_status, numeric_score, descriptive_value, rubric_levels_json, competency_rating, remarks')
      .eq('school_id', schoolId).eq('assessment_item_id', selectedItemId);
    if (scoreError) {
      setError('Could not load saved assessment scores.');
      return;
    }
    const next: Record<string, ScoreDraft> = {};
    for (const row of data ?? []) {
      const rubric = row.rubric_levels_json && typeof row.rubric_levels_json === 'object'
        ? String((row.rubric_levels_json as Record<string, unknown>).level_key ?? '')
        : '';
      next[row.student_id] = {
        status: row.score_status as ScoreStatus,
        numeric: row.numeric_score === null ? '' : String(row.numeric_score),
        descriptive: row.descriptive_value ?? '',
        rubric,
        competency: (row.competency_rating ?? '') as CompetencyRating | '',
        remarks: row.remarks ?? '',
      };
    }
    setScores(next);
    setScoresDirty(false);
  }, [schoolId, selectedItemId]);

  useEffect(() => { void loadOfferings(); }, [loadOfferings]);
  useEffect(() => { void loadOfferingData(); }, [loadOfferingData]);
  useEffect(() => { void loadScores(); }, [loadScores]);

  const updateScore = (studentId: string, patch: Partial<ScoreDraft>) => {
    setScoresDirty(true);
    setScores((current) => ({
      ...current,
      [studentId]: { ...(current[studentId] ?? EMPTY_SCORE), ...patch },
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
    if (!supabase || !schoolId || !selectedItem || !canManageScores) return;
    if (Object.keys(scores).length === 0) {
      setNotice('No score changes to save yet. Enter a score or update a learner status first.');
      return;
    }
    setSaving(true);
    setError(null);
    const rows = Object.entries(scores).map(([studentId, draft]) => {
      const isRecorded = draft.status === 'recorded';
      const numeric = selectedItem.assessment_mode === 'numerical' && isRecorded && draft.numeric.trim() !== ''
        ? Number(draft.numeric)
        : null;
      return {
        school_id: schoolId,
        assessment_item_id: selectedItem.id,
        student_id: studentId,
        score_status: draft.status,
        numeric_score: numeric,
        descriptive_value: selectedItem.assessment_mode === 'descriptive' && isRecorded ? draft.descriptive.trim() || null : null,
        rubric_levels_json: selectedItem.assessment_mode === 'rubric' && isRecorded && draft.rubric
          ? { level_key: draft.rubric }
          : null,
        competency_rating: selectedItem.assessment_mode === 'competency' && isRecorded && draft.competency
          ? draft.competency
          : null,
        remarks: draft.remarks.trim(),
        entered_by: session?.user.id ?? null,
      };
    });
    const invalidNumeric = rows.some((row) => row.score_status === 'recorded' && selectedItem.assessment_mode === 'numerical' &&
      (row.numeric_score === null || !Number.isFinite(row.numeric_score) || row.numeric_score < 0 ||
       (selectedItem.max_score !== null && row.numeric_score > selectedItem.max_score)));
    if (invalidNumeric) {
      setError(`Enter valid numerical scores from 0 to ${selectedItem.max_score ?? 'the allowed maximum'} or mark the learner missing/excused/exempt.`);
      setSaving(false);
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
    setNotice(`Saved ${rows.length} learner score record(s).`);
  };

  const handleCalculateAndSubmit = async () => {
    if (!supabase || !schoolId || !selectedOffering || !config || !canManageScores) return;
    if (scoresDirty) {
      setError('Save your current assessment edits before calculating and submitting the class record.');
      return;
    }
    if (items.length === 0 || students.length === 0) {
      setError('Add assessments and confirm the enrolled learner roster before submission.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const { data: scoreRows, error: scoreLoadError } = await supabase.from('assessment_scores')
      .select('student_id, assessment_item_id, score_status, numeric_score, descriptive_value, rubric_levels_json, competency_rating')
      .eq('school_id', schoolId)
      .in('assessment_item_id', items.map((item) => item.id));
    if (scoreLoadError) {
      setSubmitting(false);
      setError('Could not load the complete saved assessment evidence for calculation.');
      return;
    }
    const expectedEvidenceRows = students.length * items.length;
    if ((scoreRows ?? []).length !== expectedEvidenceRows) {
      setSubmitting(false);
      setError('Submission blocked. Record a score or explicitly mark each learner as missing, excused, or exempt for every assessment before calculating the class record.');
      return;
    }
    const itemInputs: AssessmentItemInput[] = items.map((item) => ({
      item_id: item.id,
      component_key: item.component_key,
      title: item.title,
      assessment_mode: item.assessment_mode,
      ...(item.max_score !== null ? { max_score: item.max_score } : {}),
    }));
    const resultRows = [];
    const resultErrors: string[] = [];
    for (const student of students) {
      const learnerScores: LearnerScoreInput[] = (scoreRows ?? [])
        .filter((row) => row.student_id === student.id)
        .map((row) => {
          const rubric = row.rubric_levels_json && typeof row.rubric_levels_json === 'object'
            ? String((row.rubric_levels_json as Record<string, unknown>).level_key ?? '')
            : '';
          return {
            item_id: row.assessment_item_id,
            status: row.score_status as ScoreStatus,
            numeric_score: row.numeric_score === null ? null : Number(row.numeric_score),
            descriptive_value: row.descriptive_value,
            rubric_level_key: rubric || null,
            competency_rating: (row.competency_rating ?? null) as CompetencyRating | null,
          };
        });
      const computed = calculateLearnerResult(config.definition_json, itemInputs, learnerScores);
      if (computed.status !== 'complete' || (computed.final_numeric_grade === null && !computed.final_descriptor)) {
        resultErrors.push(student.last_name + ', ' + student.first_name + ': ' +
          (computed.validation_errors.join(' ') || 'Incomplete evidence; no publishable result yet.'));
        continue;
      }
      resultRows.push({
        school_id: schoolId,
        class_offering_id: selectedOffering.id,
        student_id: student.id,
        config_version_id: config.id,
        engine_version: ENGINE_VERSION,
        result_status: 'draft',
        raw_weighted_score: computed.raw_weighted_score,
        final_numeric_grade: computed.final_numeric_grade,
        final_descriptor: computed.final_descriptor,
        competency_summary: {
          component_details: computed.component_details,
          warnings: computed.warnings,
          passed: computed.passed,
        },
        input_snapshot_json: computed.input_snapshot,
        // Replaced with a database-generated SHA-256 checksum by the submission RPC.
        snapshot_checksum: '0'.repeat(64),
      });
    }
    if (resultErrors.length > 0) {
      setSubmitting(false);
      const preview = resultErrors.slice(0, 4).join(' | ');
      setError('Submission blocked. Resolve incomplete or invalid learner results first: ' + preview +
        (resultErrors.length > 4 ? ' (+' + (resultErrors.length - 4) + ' more)' : ''));
      return;
    }
    const { data: savedResults, error: resultSaveError } = await supabase.from('computed_results')
      .upsert(resultRows, { onConflict: 'school_id,class_offering_id,student_id' })
      .select('id');
    if (resultSaveError || !savedResults || savedResults.length !== students.length) {
      setSubmitting(false);
      setError('Calculated drafts could not be saved for every enrolled learner. No submission was sent for review.');
      return;
    }
    const { data: batchId, error: submitError } = await supabase.rpc('submit_grade_batch', {
      p_school_id: schoolId,
      p_class_offering_id: selectedOffering.id,
      p_result_ids: savedResults.map((row) => row.id),
    });
    setSubmitting(false);
    if (submitError || !batchId) {
      setError(submitError?.message?.includes('permission')
        ? 'Submission was not accepted. Confirm your class assignment and submission permission.'
        : 'Calculated drafts were saved, but submission was not accepted. Check the class roster and active grading configuration, then retry.');
      return;
    }
    setNotice('Class record submitted for independent administrator review. Submission reference: ' + batchId);
  };

  const offeringLabel = (offering: Offering) => {
    const subject = subjects.find((item) => item.id === offering.learning_area_id)?.label ?? 'Subject';
    const section = sections.find((item) => item.id === offering.section_id)?.label ?? 'Section';
    const period = periods.find((item) => item.id === offering.academic_period_id)?.label ?? 'Period';
    return `${section} · ${subject} · ${period}`;
  };

  const componentOptions = useMemo(() => components, [components]);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Teacher Workspace"
        title="Class Gradebook"
        description="Enter assessment evidence for your assigned class offerings. Learners and grading setups are loaded from school records and protected by database policies."
      />
      {!schoolId && <section className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-secondary">Sign in with an active school membership to access your assigned classes.</section>}
      {schoolId && !canManageScores && <section className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-secondary">Your account can view authorized class records, but score entry requires the <code>assessments.manage_assigned</code> permission.</section>}
      {error && <div role="alert" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-blocked">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-verified">{notice}</div>}
      {loading ? <p className="text-sm text-ink-muted">Loading assigned classes…</p> : null}
      {schoolId && !loading && offerings.length === 0 && <section className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-secondary">No active class offerings are visible to your account. Ask an administrator to assign you to a section and subject for the current academic period.</section>}
      {offerings.length > 0 && (
        <>
          <section className="rounded-lg border border-line bg-surface p-5">
            <label htmlFor="teacher-offering" className="block text-xs font-semibold text-ink">Class offering</label>
            <select id="teacher-offering" value={selectedOfferingId} onChange={(event) => setSelectedOfferingId(event.target.value)} className="mt-2 min-h-[46px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink">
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
                <div className="flex items-end"><button type="submit" disabled={creatingItem || !components.length} className="min-h-[44px] w-full rounded-md bg-navy px-4 text-sm font-medium text-white disabled:opacity-60">{creatingItem ? 'Creating…' : 'Add assessment'}</button></div>
              </form>
            </section>
          )}

          <section className="rounded-lg border border-line bg-surface p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-[220px] flex-1">
                <label htmlFor="teacher-assessment" className="block text-xs font-semibold text-ink">Assessment to record</label>
                <select id="teacher-assessment" value={selectedItemId} onChange={(event) => setSelectedItemId(event.target.value)} className="mt-2 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink">
                  {items.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.assessment_mode}</option>)}
                </select>
              </div>
              {canManageScores && selectedItem && <button type="button" onClick={() => void handleSaveScores()} disabled={saving || students.length === 0 || Object.keys(scores).length === 0} className="min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-60">{saving ? 'Saving scores…' : 'Save scores'}</button>}
              {canManageScores && config && selectedOffering && <button type="button" onClick={() => void handleCalculateAndSubmit()} disabled={submitting || saving || scoresDirty || students.length === 0 || items.length === 0} className="min-h-[44px] rounded-md border border-line-strong bg-surface px-5 text-sm font-medium text-ink disabled:opacity-60">{submitting ? 'Calculating & submitting…' : 'Calculate & submit for review'}</button>}
            </div>
            {!assignment && <p className="mt-4 rounded-md border border-line bg-surface-muted p-3 text-sm text-ink-secondary">No published grading configuration is assigned to this offering. Ask the administrator to assign an approved version before creating assessments.</p>}
            {items.length === 0 && assignment && <p className="mt-4 text-sm text-ink-muted">No assessments yet. Create the first assessment above.</p>}
            {selectedItem && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead><tr className="border-b border-line text-xs text-ink-muted"><th className="py-3 pr-3">Learner</th><th className="py-3 pr-3">Score / evidence</th><th className="py-3 pr-3">Status</th><th className="py-3">Remarks</th></tr></thead>
                  <tbody>
                    {students.map((student) => {
                      const draft = scores[student.id] ?? EMPTY_SCORE;
                      const rubricLevels = selectedItem.rubric_criteria ?? [];
                      return <tr key={student.id} className="border-b border-line align-top">
                        <td className="py-3 pr-3"><div className="font-medium text-ink">{student.last_name}, {student.first_name}</div><div className="font-mono text-xs text-ink-muted">{student.student_number}</div></td>
                        <td className="py-3 pr-3">
                          {selectedItem.assessment_mode === 'numerical' && <input aria-label={`Score for ${student.first_name} ${student.last_name}`} type="number" min="0" max={selectedItem.max_score ?? undefined} step="0.01" value={draft.numeric} onChange={(event) => updateScore(student.id, { numeric: event.target.value, status: 'recorded' })} disabled={!canManageScores} className="min-h-[40px] w-28 rounded-md border border-line-strong bg-surface px-2 text-sm disabled:opacity-60" placeholder={selectedItem.max_score ? `/ ${selectedItem.max_score}` : 'Score'} />}
                          {selectedItem.assessment_mode === 'descriptive' && <textarea aria-label={`Evidence for ${student.first_name} ${student.last_name}`} value={draft.descriptive} onChange={(event) => updateScore(student.id, { descriptive: event.target.value, status: 'recorded' })} disabled={!canManageScores} rows={2} className="min-h-[44px] w-64 rounded-md border border-line-strong bg-surface p-2 text-sm" placeholder="Describe evidence or achievement…" />}
                          {selectedItem.assessment_mode === 'rubric' && <select aria-label={`Rubric level for ${student.first_name} ${student.last_name}`} value={draft.rubric} onChange={(event) => updateScore(student.id, { rubric: event.target.value, status: 'recorded' })} disabled={!canManageScores} className="min-h-[40px] w-48 rounded-md border border-line-strong bg-surface px-2 text-sm"><option value="">Choose level</option>{rubricLevels.map((level) => <option key={level.level_key} value={level.level_key}>{level.label} · {level.points} pts</option>)}</select>}
                          {selectedItem.assessment_mode === 'competency' && <select aria-label={`Competency rating for ${student.first_name} ${student.last_name}`} value={draft.competency} onChange={(event) => updateScore(student.id, { competency: event.target.value as CompetencyRating, status: 'recorded' })} disabled={!canManageScores} className="min-h-[40px] w-48 rounded-md border border-line-strong bg-surface px-2 text-sm"><option value="">Choose rating</option>{(['beginning','developing','proficient','advanced','not_observed'] as CompetencyRating[]).map((rating) => <option key={rating} value={rating}>{rating.replace('_',' ')}</option>)}</select>}
                        </td>
                        <td className="py-3 pr-3"><select aria-label={`Status for ${student.first_name} ${student.last_name}`} value={draft.status} onChange={(event) => updateScore(student.id, { status: event.target.value as ScoreStatus })} disabled={!canManageScores} className="min-h-[40px] rounded-md border border-line-strong bg-surface px-2 text-xs"><option value="recorded">Recorded</option><option value="missing">Missing</option><option value="excused">Excused</option><option value="exempt">Exempt</option></select></td>
                        <td className="py-3"><input aria-label={`Remarks for ${student.first_name} ${student.last_name}`} value={draft.remarks} onChange={(event) => updateScore(student.id, { remarks: event.target.value })} disabled={!canManageScores} maxLength={500} className="min-h-[40px] w-48 rounded-md border border-line-strong bg-surface px-2 text-xs" placeholder="Optional remarks" /></td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">Save every assessment first, then calculate and submit the class record. The grading engine uses the assigned published configuration; an authorized administrator must independently review and approve it before results are finalized.</p>
          </section>
        </>
      )}
    </div>
  );
}
