import type { SupabaseClient } from '@supabase/supabase-js';
import { calculateLearnerResult, ENGINE_VERSION, validateConfigWeights } from '../src/features/grading/calculationEngine.ts';
import type {
  AssessmentItemInput,
  CompetencyRating,
  GradingConfigDefinition,
  LearnerScoreInput,
  ScoreStatus,
} from '../src/features/grading/calculationTypes.ts';

export interface GradeSubmissionResult {
  batchId: string;
  learnerCount: number;
  configVersionId: string;
}

export class GradeSubmissionError extends Error {
  constructor(message: string, public readonly statusCode = 400) {
    super(message);
    this.name = 'GradeSubmissionError';
  }
}

export interface EvidenceMatrixRow {
  student_id: string;
  assessment_item_id: string;
}

/**
 * Enforces exactly one evidence row for every enrolled learner × active assessment.
 * This is deliberately independent of Supabase so the integrity boundary is testable.
 */
export function assertCompleteEvidenceMatrix(
  studentIds: string[],
  itemIds: string[],
  rows: EvidenceMatrixRow[],
): void {
  if (new Set(studentIds).size !== studentIds.length || new Set(itemIds).size !== itemIds.length) {
    throw new GradeSubmissionError('The active learner roster or assessment list contains duplicate IDs.');
  }
  const enrolled = new Set(studentIds);
  const activeItems = new Set(itemIds);
  const pairs = new Set<string>();
  for (const row of rows) {
    if (!enrolled.has(row.student_id) || !activeItems.has(row.assessment_item_id)) {
      throw new GradeSubmissionError('Saved assessment evidence contains a learner or assessment outside the active class roster.');
    }
    const key = row.student_id + ':' + row.assessment_item_id;
    if (pairs.has(key)) {
      throw new GradeSubmissionError('Duplicate saved evidence exists for a learner and assessment. Resolve it before submitting.');
    }
    pairs.add(key);
  }
  if (pairs.size !== studentIds.length * itemIds.length) {
    throw new GradeSubmissionError('Record a score or explicitly mark every learner as missing, excused, or exempt for every assessment before submitting.');
  }
}

/**
 * Reads source data with the caller's RLS-scoped client, calculates on the trusted
 * server, and writes immutable calculation drafts with the server-only service client.
 */
export async function calculateAndSubmitGradeBatch(
  userClient: SupabaseClient,
  adminClient: SupabaseClient,
  schoolId: string,
  classOfferingId: string,
): Promise<GradeSubmissionResult> {
  const { error: authorizationError } = await userClient.rpc('assert_teacher_offering_submission', {
    p_school_id: schoolId,
    p_class_offering_id: classOfferingId,
  });
  if (authorizationError) {
    throw new GradeSubmissionError(authorizationError.message, 403);
  }

  const { data: offering, error: offeringError } = await userClient
    .from('class_offerings')
    .select('id')
    .eq('school_id', schoolId)
    .eq('id', classOfferingId)
    .eq('status', 'active')
    .maybeSingle();
  if (offeringError || !offering) {
    throw new GradeSubmissionError('You do not have access to this active class offering.', 403);
  }

  const { data: assignment, error: assignmentError } = await userClient
    .from('configuration_assignments')
    .select('config_version_id')
    .eq('school_id', schoolId)
    .eq('class_offering_id', classOfferingId)
    .eq('status', 'active')
    .maybeSingle();
  if (assignmentError || !assignment?.config_version_id) {
    throw new GradeSubmissionError('Exactly one active published grading configuration must be assigned.');
  }

  const { data: configRow, error: configError } = await userClient
    .from('grading_configuration_versions')
    .select('id, version_number, status, definition_json')
    .eq('school_id', schoolId)
    .eq('id', assignment.config_version_id)
    .maybeSingle();
  if (configError || !configRow || configRow.status !== 'published') {
    throw new GradeSubmissionError('The assigned grading configuration is unavailable or is not published.');
  }
  const config = configRow.definition_json as GradingConfigDefinition;
  if (!config || typeof config !== 'object' || !Array.isArray(config.components)
    || !Array.isArray(config.conversion_scale)) {
    throw new GradeSubmissionError('The published grading configuration has an unsupported or incomplete definition.');
  }
  if (config.config_version !== configRow.version_number) {
    throw new GradeSubmissionError('The published grading configuration version does not match its stored version record.');
  }
  const configErrors = validateConfigWeights(config);
  if (configErrors.length > 0) {
    throw new GradeSubmissionError('The published grading configuration is invalid: ' + configErrors.join(' '));
  }

  const [enrollmentRes, itemRes] = await Promise.all([
    userClient.from('student_subject_enrollments')
      .select('student_id')
      .eq('school_id', schoolId)
      .eq('class_offering_id', classOfferingId)
      .eq('enrollment_status', 'enrolled'),
    userClient.from('assessment_items')
      .select('id, item_code, title, component_key, config_version_id, assessment_mode, max_score, rubric_criteria, competency_code, sequence_no')
      .eq('school_id', schoolId)
      .eq('class_offering_id', classOfferingId)
      .eq('is_archived', false)
      .order('sequence_no', { ascending: true })
      .order('id', { ascending: true }),
  ]);
  if (enrollmentRes.error || itemRes.error) {
    throw new GradeSubmissionError('Could not load the assigned class roster or assessments.', 403);
  }
  const studentIds = [...new Set((enrollmentRes.data ?? []).map((row) => row.student_id))];
  const items = itemRes.data ?? [];
  if (!studentIds.length || !items.length) {
    throw new GradeSubmissionError('The class must have enrolled learners and at least one assessment before submission.');
  }

  const [studentRes, scoreRes] = await Promise.all([
    userClient.from('student_profiles')
      .select('id, first_name, last_name')
      .eq('school_id', schoolId)
      .in('id', studentIds)
      .eq('status', 'active')
      .order('last_name', { ascending: true }),
    userClient.from('assessment_scores')
      .select('student_id, assessment_item_id, score_status, numeric_score, descriptive_value, rubric_levels_json, competency_rating')
      .eq('school_id', schoolId)
      .in('assessment_item_id', items.map((item) => item.id)),
  ]);
  if (studentRes.error || scoreRes.error) {
    throw new GradeSubmissionError('Could not load learner names or saved assessment evidence.', 403);
  }
  const students = studentRes.data ?? [];
  if (students.length !== studentIds.length) {
    throw new GradeSubmissionError('The active learner roster could not be verified.');
  }
  assertCompleteEvidenceMatrix(
    students.map((student) => student.id),
    items.map((item) => item.id),
    scoreRes.data ?? [],
  );

  for (const item of items) {
    const component = config.components.find((candidate) => candidate.key === item.component_key);
    if (item.config_version_id !== configRow.id || !component || component.assessment_mode !== item.assessment_mode) {
      throw new GradeSubmissionError('An assessment does not match the active published grading configuration. Ask an administrator to correct the class setup.');
    }
    if (item.assessment_mode === 'numerical' && (!item.max_score || Number(item.max_score) <= 0)) {
      throw new GradeSubmissionError('A numerical assessment has an invalid maximum score.');
    }
  }

  const itemInputs: AssessmentItemInput[] = items.map((item) => ({
    item_id: item.id,
    component_key: item.component_key,
    title: item.title,
    assessment_mode: item.assessment_mode,
    ...(item.max_score !== null ? { max_score: item.max_score } : {}),
  }));

  const resultRows = [];
  for (const student of students) {
    const learnerScores: LearnerScoreInput[] = (scoreRes.data ?? [])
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
    const computed = calculateLearnerResult(config, itemInputs, learnerScores);
    if (computed.status !== 'complete' || (computed.final_numeric_grade === null && !computed.final_descriptor)) {
      throw new GradeSubmissionError(
        student.last_name + ', ' + student.first_name + ': ' +
        (computed.validation_errors.join(' ') || 'Evidence is incomplete; no final result can be submitted.'),
      );
    }
    resultRows.push({
      school_id: schoolId,
      class_offering_id: classOfferingId,
      student_id: student.id,
      config_version_id: configRow.id,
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
      // A valid-format placeholder is replaced with a database-generated SHA-256 checksum at submit time.
      snapshot_checksum: '0'.repeat(64),
    });
  }

  const { data: savedResults, error: saveError } = await adminClient
    .from('computed_results')
    .upsert(resultRows, { onConflict: 'school_id,class_offering_id,student_id' })
    .select('id');
  if (saveError || !savedResults || savedResults.length !== students.length) {
    throw new GradeSubmissionError('Calculated drafts could not be saved for every learner. The class record was not submitted.', 409);
  }

  const { data: batchId, error: submitError } = await userClient.rpc('submit_grade_batch', {
    p_school_id: schoolId,
    p_class_offering_id: classOfferingId,
    p_result_ids: savedResults.map((row) => row.id),
  });
  if (submitError || !batchId) {
    throw new GradeSubmissionError(
      submitError?.message ?? 'The class record could not be submitted for administrator review.',
      409,
    );
  }
  return { batchId, learnerCount: students.length, configVersionId: configRow.id };
}
