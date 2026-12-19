import { z } from 'zod';

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.');

export const schoolYearSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3, 'Code must be at least 3 characters.')
      .max(32, 'Code must be 32 characters or fewer.'),
    label: z.string().trim().min(3, 'Enter a readable school year label.'),
    start_date: isoDate,
    end_date: isoDate,
    status: z.enum(['planned', 'active', 'locked', 'archived']).default('planned'),
  })
  .refine((data) => data.end_date > data.start_date, {
    path: ['end_date'],
    message: 'End date must be after start date.',
  });

export const academicPeriodSchema = z
  .object({
    school_year_id: z.string().uuid('Select a valid school year.'),
    code: z.string().trim().min(1, 'Period code is required.').max(20),
    label: z.string().trim().min(2, 'Period label is required.'),
    period_type: z.enum(['quarter', 'term', 'trimester', 'semester', 'summer', 'custom']),
    sequence_no: z.coerce
      .number()
      .int('Sequence must be a whole number.')
      .min(1, 'Sequence must be at least 1.')
      .max(20, 'Sequence must be 20 or fewer.'),
    start_date: isoDate,
    end_date: isoDate,
  })
  .refine((data) => data.end_date >= data.start_date, {
    path: ['end_date'],
    message: 'End date cannot be earlier than start date.',
  });

export const gradeLevelSchema = z.object({
  code: z.string().trim().min(1, 'Code is required.').max(20),
  label: z.string().trim().min(2, 'Label is required.'),
  stage: z.enum(['kindergarten', 'elementary', 'junior_high', 'senior_high', 'custom']),
  sort_order: z.coerce.number().int().min(0).max(99),
});

export const curriculumSchema = z.object({
  code: z.string().trim().min(2, 'Code is required.').max(40),
  title: z.string().trim().min(3, 'Title is required.'),
  issuing_authority: z.string().trim().max(120).optional().default(''),
});

export const learningAreaSchema = z.object({
  curriculum_version_id: z.string().uuid('Select a curriculum version.'),
  code: z.string().trim().min(2, 'Subject code is required.').max(32),
  title: z.string().trim().min(2, 'Subject title is required.'),
  track: z.string().trim().max(80).optional().default(''),
});

export const sectionSchema = z.object({
  school_year_id: z.string().uuid('Select a school year.'),
  grade_level_id: z.string().uuid('Select a grade level.'),
  name: z.string().trim().min(2, 'Section name is required.').max(80),
  adviser_teacher_id: z.string().uuid().optional().or(z.literal('')),
  capacity: z
    .union([z.coerce.number().int().min(1).max(200), z.literal('')])
    .optional(),
});

export const classOfferingSchema = z.object({
  academic_period_id: z.string().uuid('Select an academic period.'),
  section_id: z.string().uuid('Select a host section.'),
  learning_area_id: z.string().uuid('Select a learning area / subject.'),
  primary_teacher_id: z.string().uuid().optional().or(z.literal('')),
});

export const studentSchema = z.object({
  student_number: z
    .string()
    .trim()
    .min(2, 'Internal student number is required.')
    .max(40),
  first_name: z.string().trim().min(1, 'First name is required.').max(80),
  middle_name: z.string().trim().max(80).optional().default(''),
  last_name: z.string().trim().min(1, 'Last name is required.').max(80),
  suffix: z.string().trim().max(20).optional().default(''),
  deped_lrn: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((value) => value === '' || /^[0-9]{12}$/.test(value), {
      message: 'Optional DepEd LRN must be exactly 12 digits.',
    }),
});

export const subjectEnrollmentSchema = z.object({
  student_id: z.string().uuid('Select a student.'),
  class_offering_id: z.string().uuid('Select a class offering.'),
  enrollment_type: z.enum(['regular', 'irregular', 'back_subject', 'remedial', 'audit']),
});

export function extractFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
