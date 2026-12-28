-- EduCore Migration 0022: keep unpublished assessment evidence and calculations staff-only.
--
-- Students and guardians must receive academic results only through official,
-- immutable report_snapshots. Draft assessment evidence and finalized-but-not-yet
-- published computed results are internal workflow data.

begin;

drop policy if exists assessment_scores_select_scoped on public.assessment_scores;
create policy assessment_scores_select_scoped
  on public.assessment_scores for select
  to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or exists (
      select 1
      from public.assessment_items ai
      where ai.school_id = assessment_scores.school_id
        and ai.id = assessment_scores.assessment_item_id
        and private.is_assigned_teacher(ai.school_id, ai.class_offering_id)
    )
  );

drop policy if exists computed_results_select_scoped on public.computed_results;
create policy computed_results_select_scoped
  on public.computed_results for select
  to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.is_assigned_teacher(school_id, class_offering_id)
    or (
      private.has_permission(school_id, 'results.read_advisory')
      and exists (
        select 1
        from public.class_offerings co
        where co.school_id = computed_results.school_id
          and co.id = computed_results.class_offering_id
          and private.is_section_adviser(co.school_id, co.section_id)
      )
    )
  );

comment on policy assessment_scores_select_scoped on public.assessment_scores is
  'Raw assessment evidence is visible only to school results readers and assigned teachers; students and guardians use official report snapshots.';
comment on policy computed_results_select_scoped on public.computed_results is
  'Calculated results remain staff-only until published as immutable official report snapshots.';

commit;
