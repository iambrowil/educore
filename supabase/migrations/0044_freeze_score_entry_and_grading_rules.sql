-- EduCore Migration 0044: retire score entry and grading-rule writes (owner decision 2026-12-29).
-- EduCore consolidates teacher-issued grades and does not compute them.
-- Additive; no data is changed or deleted and read access is unchanged.
-- Review and publishing of batches submitted before this migration are left in place.
-- Rollback: grant the same privileges back to authenticated.

begin;

revoke insert, update, delete on
  public.assessment_items,
  public.assessment_scores,
  public.computed_results,
  public.grading_configurations,
  public.grading_configuration_versions,
  public.configuration_assignments,
  public.grading_config_approvals
from public, anon, authenticated;

revoke execute on function public.submit_grade_batch(uuid, uuid, jsonb) from public, anon, authenticated;

commit;
