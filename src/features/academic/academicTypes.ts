export type SchoolYearStatus = 'planned' | 'active' | 'locked' | 'archived';

export type AcademicPeriodType =
  | 'quarter'
  | 'term'
  | 'trimester'
  | 'semester'
  | 'summer'
  | 'custom';

export type GradeStage =
  | 'kindergarten'
  | 'elementary'
  | 'junior_high'
  | 'senior_high'
  | 'custom';

export type EnrollmentType =
  | 'regular'
  | 'irregular'
  | 'back_subject'
  | 'remedial'
  | 'audit';

export interface SchoolYearRecord {
  id: string;
  school_id: string;
  code: string;
  label: string;
  start_date: string;
  end_date: string;
  status: SchoolYearStatus;
}

export interface AcademicPeriodRecord {
  id: string;
  school_id: string;
  school_year_id: string;
  code: string;
  label: string;
  period_type: AcademicPeriodType;
  sequence_no: number;
  start_date: string;
  end_date: string;
  is_locked: boolean;
}

export interface GradeLevelRecord {
  id: string;
  school_id: string;
  code: string;
  label: string;
  stage: GradeStage;
  sort_order: number;
  is_active: boolean;
}

export interface CurriculumRecord {
  id: string;
  school_id: string | null;
  code: string;
  title: string;
  issuing_authority: string;
  is_active: boolean;
}

export interface CurriculumVersionRecord {
  id: string;
  school_id: string | null;
  curriculum_id: string;
  version_label: string;
  effective_date: string;
  status: 'draft' | 'active' | 'superseded' | 'archived';
}

export interface LearningAreaRecord {
  id: string;
  school_id: string;
  curriculum_version_id: string;
  code: string;
  title: string;
  track: string;
  is_active: boolean;
}

export interface TeacherSummaryRecord {
  id: string;
  display_name?: string;
  email?: string;
  school_id: string;
  employee_number: string | null;
  position_title: string;
  employment_status: string;
}

export interface ComputedResultSummary {
  id: string;
  class_offering_id: string;
  student_id: string;
  result_status: 'draft' | 'finalized' | 'revised';
  final_numeric_grade: number | null;
  final_descriptor: string | null;
  updated_at: string;
  finalized_at: string | null;
}

export interface SectionRecord {
  id: string;
  school_id: string;
  school_year_id: string;
  grade_level_id: string;
  name: string;
  adviser_teacher_id: string | null;
  capacity: number | null;
  status: 'active' | 'archived';
}

export interface ClassOfferingRecord {
  id: string;
  school_id: string;
  academic_period_id: string;
  section_id: string;
  learning_area_id: string;
  primary_teacher_id: string | null;
  status: 'planned' | 'active' | 'locked' | 'archived';
}

export interface StudentRecord {
  id: string;
  school_id: string;
  student_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  suffix: string | null;
  status: 'active' | 'transferred_out' | 'graduated' | 'inactive' | 'archived';
  deped_lrn?: string | null;
  lrn_verification_status?: string | null;
}

export interface SectionEnrollmentRecord {
  id: string;
  school_id: string;
  student_id: string;
  school_year_id: string;
  section_id: string;
  enrollment_status: 'active' | 'transferred_section' | 'transferred_out' | 'withdrawn' | 'completed';
  effective_from: string;
  effective_to: string | null;
}

export interface SubjectEnrollmentRecord {
  id: string;
  school_id: string;
  student_id: string;
  class_offering_id: string;
  enrollment_type: EnrollmentType;
  enrollment_status: 'enrolled' | 'dropped' | 'transferred' | 'completed';
  effective_from: string;
}

export interface AcademicSnapshot {
  schoolYears: SchoolYearRecord[];
  academicPeriods: AcademicPeriodRecord[];
  gradeLevels: GradeLevelRecord[];
  curricula: CurriculumRecord[];
  curriculumVersions: CurriculumVersionRecord[];
  learningAreas: LearningAreaRecord[];
  teachers: TeacherSummaryRecord[];
  sections: SectionRecord[];
  offerings: ClassOfferingRecord[];
  students: StudentRecord[];
  sectionEnrollments: SectionEnrollmentRecord[];
  subjectEnrollments: SubjectEnrollmentRecord[];
}
