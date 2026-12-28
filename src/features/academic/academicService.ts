import { supabase } from '../../lib/supabase';
import type { AcademicSnapshot, ComputedResultSummary, StudentRecord } from './academicTypes';

interface ServiceResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

function getClient() {
  if (!supabase) {
    return null;
  }
  return supabase;
}

export async function fetchAcademicSnapshot(
  schoolId: string,
  canReadLrn: boolean,
): Promise<ServiceResult<AcademicSnapshot>> {
  const client = getClient();
  if (!client) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  try {
    const [
      syRes,
      apRes,
      glRes,
      currRes,
      cvRes,
      laRes,
      tpRes,
      secRes,
      offRes,
      stuRes,
      secEnrRes,
      subEnrRes,
    ] = await Promise.all([
      client
        .from('school_years')
        .select('id, school_id, code, label, start_date, end_date, status')
        .eq('school_id', schoolId)
        .order('start_date', { ascending: false }),
      client
        .from('academic_periods')
        .select('id, school_id, school_year_id, code, label, period_type, sequence_no, start_date, end_date, is_locked')
        .eq('school_id', schoolId)
        .order('sequence_no', { ascending: true }),
      client
        .from('grade_levels')
        .select('id, school_id, code, label, stage, sort_order, is_active')
        .eq('school_id', schoolId)
        .order('sort_order', { ascending: true }),
      client
        .from('curricula')
        .select('id, school_id, code, title, issuing_authority, is_active')
        .or(`school_id.is.null,school_id.eq.${schoolId}`)
        .order('title', { ascending: true }),
      client
        .from('curriculum_versions')
        .select('id, school_id, curriculum_id, version_label, effective_date, status')
        .or(`school_id.is.null,school_id.eq.${schoolId}`)
        .order('effective_date', { ascending: false }),
      client
        .from('learning_areas')
        .select('id, school_id, curriculum_version_id, code, title, track, is_active')
        .eq('school_id', schoolId)
        .order('title', { ascending: true }),
      client
        .from('teacher_profiles')
        .select('id, school_id, employee_number, position_title, employment_status, membership:school_memberships!teacher_profiles_membership_fk(profile:profiles(display_name,email))')
        .eq('school_id', schoolId)
        .order('employee_number', { ascending: true }),
      client
        .from('sections')
        .select('id, school_id, school_year_id, grade_level_id, name, adviser_teacher_id, capacity, status')
        .eq('school_id', schoolId)
        .order('name', { ascending: true }),
      client
        .from('class_offerings')
        .select('id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id, status')
        .eq('school_id', schoolId),
      canReadLrn
        ? client
            .from('student_profiles_with_lrn')
            .select('id, school_id, student_number, first_name, middle_name, last_name, suffix, status, deped_lrn, lrn_verification_status')
            .eq('school_id', schoolId)
            .order('last_name', { ascending: true })
        : client
            .from('student_profiles')
            .select('id, school_id, student_number, first_name, middle_name, last_name, suffix, status')
            .eq('school_id', schoolId)
            .order('last_name', { ascending: true }),
      client
        .from('student_section_enrollments')
        .select('id, school_id, student_id, school_year_id, section_id, enrollment_status, effective_from, effective_to')
        .eq('school_id', schoolId),
      client
        .from('student_subject_enrollments')
        .select('id, school_id, student_id, class_offering_id, enrollment_type, enrollment_status, effective_from')
        .eq('school_id', schoolId),
    ]);

    const firstError =
      syRes.error ||
      apRes.error ||
      glRes.error ||
      currRes.error ||
      cvRes.error ||
      laRes.error ||
      tpRes.error ||
      secRes.error ||
      offRes.error ||
      stuRes.error ||
      secEnrRes.error ||
      subEnrRes.error;

    if (firstError) {
      return {
        ok: false,
        error: 'Could not load academic records. Confirm Migrations 0004–0006 are applied and your role has access.',
      };
    }

    return {
      ok: true,
      data: {
        schoolYears: syRes.data ?? [],
        academicPeriods: apRes.data ?? [],
        gradeLevels: glRes.data ?? [],
        curricula: currRes.data ?? [],
        curriculumVersions: cvRes.data ?? [],
        learningAreas: laRes.data ?? [],
        teachers: (tpRes.data ?? []).map((teacher) => ({
          ...teacher,
          display_name: teacher.membership?.[0]?.profile?.[0]?.display_name ?? '',
          email: teacher.membership?.[0]?.profile?.[0]?.email ?? '',
        })),
        sections: secRes.data ?? [],
        offerings: offRes.data ?? [],
        students: (stuRes.data ?? []) as StudentRecord[],
        sectionEnrollments: secEnrRes.data ?? [],
        subjectEnrollments: subEnrRes.data ?? [],
      },
    };
  } catch {
    return { ok: false, error: 'Network error while loading academic structure.' };
  }
}

export async function createSchoolYear(
  schoolId: string,
  payload: {
    code: string;
    label: string;
    start_date: string;
    end_date: string;
    status: 'planned' | 'active' | 'locked' | 'archived';
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { error } = await client.from('school_years').insert({
    school_id: schoolId,
    ...payload,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function createAcademicPeriod(
  schoolId: string,
  payload: {
    school_year_id: string;
    code: string;
    label: string;
    period_type: string;
    sequence_no: number;
    start_date: string;
    end_date: string;
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { error } = await client.from('academic_periods').insert({
    school_id: schoolId,
    ...payload,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function createGradeLevel(
  schoolId: string,
  payload: {
    code: string;
    label: string;
    stage: string;
    sort_order: number;
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { error } = await client.from('grade_levels').insert({
    school_id: schoolId,
    ...payload,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function createSchoolCurriculum(
  schoolId: string,
  payload: {
    code: string;
    title: string;
    issuing_authority: string;
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { data: curr, error: currErr } = await client
    .from('curricula')
    .insert({
      school_id: schoolId,
      code: payload.code,
      title: payload.title,
      issuing_authority: payload.issuing_authority,
    })
    .select('id')
    .single();

  if (currErr || !curr) {
    return { ok: false, error: currErr?.message ?? 'Could not create curriculum.' };
  }

  const { error: verErr } = await client.from('curriculum_versions').insert({
    school_id: schoolId,
    curriculum_id: curr.id,
    version_label: 'v1',
    effective_date: new Date().toISOString().slice(0, 10),
    status: 'active',
  });

  return verErr ? { ok: false, error: verErr.message } : { ok: true };
}

export async function createLearningArea(
  schoolId: string,
  payload: {
    curriculum_version_id: string;
    code: string;
    title: string;
    track: string;
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { error } = await client.from('learning_areas').insert({
    school_id: schoolId,
    ...payload,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function updateLearningArea(
  schoolId: string,
  learningAreaId: string,
  payload: { code: string; title: string; track: string },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { data, error } = await client
    .from('learning_areas')
    .update(payload)
    .eq('school_id', schoolId)
    .eq('id', learningAreaId)
    .select('id')
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'Subject was not found or you do not have permission to update it.' };
  return { ok: true };
}

export async function createSection(
  schoolId: string,
  payload: {
    school_year_id: string;
    grade_level_id: string;
    name: string;
    adviser_teacher_id: string | null;
    capacity: number | null;
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { error } = await client.from('sections').insert({
    school_id: schoolId,
    ...payload,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function updateSection(
  schoolId: string,
  sectionId: string,
  payload: {
    name: string;
    adviser_teacher_id: string | null;
    capacity: number | null;
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { data, error } = await client
    .from('sections')
    .update(payload)
    .eq('school_id', schoolId)
    .eq('id', sectionId)
    .select('id')
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'Section was not updated. Check your permission or refresh the section list.' };
  return { ok: true };
}

export async function createClassOffering(
  schoolId: string,
  payload: {
    academic_period_id: string;
    section_id: string;
    learning_area_id: string;
    primary_teacher_id: string | null;
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { error } = await client.from('class_offerings').insert({
    school_id: schoolId,
    ...payload,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function createStudentEnrollment(
  schoolId: string,
  payload: {
    student_number: string;
    first_name: string;
    middle_name: string;
    last_name: string;
    suffix: string;
    deped_lrn: string;
  },
  sectionId: string | null,
): Promise<ServiceResult<{ id: string }>> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { data, error } = await client.rpc('create_student_enrollment', {
    p_school_id: schoolId,
    p_student_number: payload.student_number,
    p_first_name: payload.first_name,
    p_middle_name: payload.middle_name || null,
    p_last_name: payload.last_name,
    p_suffix: payload.suffix || null,
    p_deped_lrn: payload.deped_lrn || null,
    p_section_id: sectionId,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { id: String(data) } };
}

export async function createSubjectEnrollment(
  schoolId: string,
  payload: {
    student_id: string;
    class_offering_id: string;
    enrollment_type: string;
  },
): Promise<ServiceResult> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { error } = await client.from('student_subject_enrollments').insert({
    school_id: schoolId,
    ...payload,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}


export async function createSectionEnrollment(
  schoolId: string,
  studentId: string,
  sectionId: string,
): Promise<ServiceResult<{ id: string }>> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { data, error } = await client.rpc('assign_existing_student_to_section', {
    p_school_id: schoolId,
    p_student_id: studentId,
    p_section_id: sectionId,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { id: String(data) } };
}


export async function transferStudentSection(
  schoolId: string,
  studentId: string,
  targetSectionId: string,
): Promise<ServiceResult<{ id: string }>> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  const { data, error } = await client.rpc('transfer_student_section', {
    p_school_id: schoolId,
    p_student_id: studentId,
    p_target_section_id: targetSectionId,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { id: String(data) } };
}

export async function fetchComputedResults(
  schoolId: string,
): Promise<ServiceResult<ComputedResultSummary[]>> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const results: ComputedResultSummary[] = [];
    const pageSize = 500;
    const maxRows = 5000;
    for (let offset = 0; offset < maxRows; offset += pageSize) {
      const { data, error } = await client
        .from('computed_results')
        .select('id, class_offering_id, student_id, result_status, final_numeric_grade, final_descriptor, updated_at, finalized_at')
        .eq('school_id', schoolId)
        .order('updated_at', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) {
        return { ok: false, error: 'Could not load grading results. Confirm results.read_school permission and the grading migrations.' };
      }
      const page = (data ?? []) as ComputedResultSummary[];
      results.push(...page);
      if (page.length < pageSize) break;
    }
    return { ok: true, data: results };
  } catch {
    return { ok: false, error: 'Network error while loading grading results.' };
  }
}

export async function recordStudentProgression(
  schoolId: string,
  payload: {
    studentId: string;
    sourceEnrollmentId: string;
    targetSchoolYearId: string;
    decision: 'promoted' | 'retained' | 'graduated' | 'transferred_out';
    targetSectionId: string | null;
    reason: string;
  },
): Promise<ServiceResult<{ id: string }>> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };
  const { data, error } = await client.rpc('record_student_progression', {
    p_school_id: schoolId,
    p_student_id: payload.studentId,
    p_source_enrollment_id: payload.sourceEnrollmentId,
    p_target_school_year_id: payload.targetSchoolYearId,
    p_decision: payload.decision,
    p_target_section_id: payload.targetSectionId,
    p_reason: payload.reason,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { id: String(data) } };
}


export interface StudentProgressionDecisionSummary {
  id: string;
  student_id: string;
  source_school_year_id: string;
  source_section_enrollment_id: string;
  target_school_year_id: string;
  decision: 'promoted' | 'retained' | 'graduated' | 'transferred_out';
  target_section_id: string | null;
  decision_reason: string;
  decided_at: string;
}

export async function fetchStudentProgressionDecisions(
  schoolId: string,
): Promise<ServiceResult<StudentProgressionDecisionSummary[]>> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };
  const { data, error } = await client
    .from('student_progression_decisions')
    .select('id, student_id, source_school_year_id, source_section_enrollment_id, target_school_year_id, target_section_id, decision, decision_reason, decided_at')
    .eq('school_id', schoolId)
    .order('decided_at', { ascending: false });
  if (error) return { ok: false, error: 'Could not load progression history. Check academics.read permission and migration 0024.' };
  return { ok: true, data: (data ?? []) as StudentProgressionDecisionSummary[] };
}

export interface StudentProgressionBatchItem {
  student_id: string;
  source_enrollment_id: string;
  decision: 'promoted' | 'retained' | 'graduated' | 'transferred_out';
  target_section_id: string | null;
  reason: string;
}

export async function recordStudentProgressionBatch(
  schoolId: string,
  targetSchoolYearId: string,
  decisions: StudentProgressionBatchItem[],
): Promise<ServiceResult<{ ids: string[] }>> {
  const client = getClient();
  if (!client) return { ok: false, error: 'Supabase is not configured.' };
  if (decisions.length < 1 || decisions.length > 500) {
    return { ok: false, error: 'Select between 1 and 500 learners.' };
  }

  const { data, error } = await client.rpc('record_student_progression_batch', {
    p_school_id: schoolId,
    p_target_school_year_id: targetSchoolYearId,
    p_decisions: decisions,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { ids: (data ?? []).map(String) } };
}
