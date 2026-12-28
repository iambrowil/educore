import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { calculateAndSubmitGradeBatch } from './gradeSubmission';

/** Minimal synthetic stand-in for the RLS-scoped and service-role clients. */
function clients(score: number | null, missingPolicy: 'zero' | 'incomplete') {
  const definition = {
    config_id: 'c', config_version: 1, title: 'Synthetic', assessment_approach: 'numerical',
    is_synthetic_preset: false, missing_score_policy: missingPolicy, rounding_mode: 'half_up',
    rounding_decimals: 0, passing_threshold: 75,
    conversion_scale: [
      { min_raw: 0, max_raw: 49.99, converted_value: 74 },
      { min_raw: 50, max_raw: 100, converted_value: 90 },
    ],
    components: [{ key: 'w', label: 'W', assessment_mode: 'numerical', weight_percent: 100 }],
  };
  const tables: Record<string, unknown> = {
    class_offerings: { id: 'o' },
    configuration_assignments: { config_version_id: 'v' },
    grading_configuration_versions: { id: 'v', version_number: 1, status: 'published', definition_json: definition },
    student_subject_enrollments: [{ student_id: 's' }],
    assessment_items: [{ id: 'a', component_key: 'w', title: 'a', config_version_id: 'v', assessment_mode: 'numerical', max_score: 100000 }],
    student_profiles: [{ id: 's', first_name: 'Test', last_name: 'Learner' }],
    assessment_scores: [{ student_id: 's', assessment_item_id: 'a', score_status: score === null ? 'missing' : 'recorded', numeric_score: score }],
  };
  const query = (data: unknown) => {
    const builder: Record<string, unknown> = {};
    for (const name of ['select', 'eq', 'in', 'order']) builder[name] = () => builder;
    builder.maybeSingle = async () => ({ data, error: null });
    builder.then = (resolve: (value: unknown) => unknown) => resolve({ data, error: null });
    return builder;
  };
  const rpc = vi.fn(async (name: string) => ({ data: name === 'submit_grade_batch' ? 'batch' : null, error: null }));
  const upsert = vi.fn(() => ({ select: async () => ({ data: [{ id: 'r' }], error: null }) }));
  return {
    rpc,
    upsert,
    user: { rpc, from: (table: string) => query(tables[table]) } as unknown as SupabaseClient,
    admin: { from: () => ({ upsert }) } as unknown as SupabaseClient,
  };
}

describe('grade submission conversion guard', () => {
  it.each([
    ['unmatched conversion', 49995, 'zero' as const],
    ['incomplete evidence', null, 'incomplete' as const],
  ])('rejects %s without saving or submitting', async (_name, score, policy) => {
    const fake = clients(score, policy);
    await expect(calculateAndSubmitGradeBatch(fake.user, fake.admin, 'school', 'o')).rejects.toThrow(/Learner, Test/);
    expect(fake.upsert).not.toHaveBeenCalled();
    expect(fake.rpc).not.toHaveBeenCalledWith('submit_grade_batch', expect.anything());
  });

  it('still submits a convertible result', async () => {
    const fake = clients(60000, 'zero');
    await expect(calculateAndSubmitGradeBatch(fake.user, fake.admin, 'school', 'o')).resolves.toMatchObject({ batchId: 'batch' });
    expect(fake.upsert).toHaveBeenCalledOnce();
  });
});
