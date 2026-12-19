import { z } from 'zod';

export const templateMetadataSchema = z.object({
  template_code: z
    .string()
    .trim()
    .min(2, 'Template code must be at least 2 characters.')
    .max(48, 'Template code must be 48 characters or fewer.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, underscores, or hyphens only.'),
  title: z
    .string()
    .trim()
    .min(2, 'Enter a descriptive template title.')
    .max(120, 'Title must be 120 characters or fewer.'),
  description: z.string().trim().max(400).optional().default(''),
  assessment_approach: z.enum([
    'numerical',
    'descriptive',
    'rubric',
    'competency',
    'hybrid',
  ]),
});

export function extractTemplateFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
