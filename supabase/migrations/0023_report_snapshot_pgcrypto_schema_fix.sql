-- EduCore Migration 0023: Resolve pgcrypto in report snapshot trigger
-- Supabase installs pgcrypto in the extensions schema. The report snapshot
-- trigger previously hard-coded public.digest(), which fails on that layout.
-- Keep the extension call schema-qualified and preserve the existing trigger
-- validation, metadata enrichment, and checksum behavior.

begin;

create or replace function private.prepare_report_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_subject_name text;
  v_section_name text;
  v_period_label text;
begin
  if auth.uid() is null or new.generated_by is distinct from auth.uid() then
    raise exception 'Report snapshot actor must match the authenticated user.'
      using errcode = '42501';
  end if;

  if new.school_year_id is not null and not exists (
    select 1 from public.school_years sy
    where sy.id = new.school_year_id and sy.school_id = new.school_id
  ) then
    raise exception 'Report snapshot school year belongs to a different school.'
      using errcode = '23503';
  end if;

  if new.academic_period_id is not null and not exists (
    select 1 from public.academic_periods ap
    where ap.id = new.academic_period_id and ap.school_id = new.school_id
  ) then
    raise exception 'Report snapshot academic period belongs to a different school.'
      using errcode = '23503';
  end if;

  if new.student_id is not null and not exists (
    select 1 from public.student_profiles sp
    where sp.id = new.student_id and sp.school_id = new.school_id
  ) then
    raise exception 'Report snapshot learner belongs to a different school.'
      using errcode = '23503';
  end if;

  if new.class_offering_id is not null then
    select la.title, sec.name, ap.label
      into v_subject_name, v_section_name, v_period_label
    from public.class_offerings co
    join public.sections sec
      on sec.school_id = co.school_id and sec.id = co.section_id
    join public.learning_areas la
      on la.school_id = co.school_id and la.id = co.learning_area_id
    join public.academic_periods ap
      on ap.school_id = co.school_id and ap.id = co.academic_period_id
    where co.school_id = new.school_id
      and co.id = new.class_offering_id;

    if not found then
      raise exception 'Report snapshot class offering is unavailable.'
        using errcode = '23503';
    end if;

    new.payload_json := new.payload_json || jsonb_build_object(
      'subject_name', v_subject_name,
      'section_name', v_section_name,
      'offering_label', concat_ws(' · ', v_subject_name, v_section_name),
      'academic_period_label', v_period_label
    );
  end if;

  new.payload_checksum := encode(extensions.digest(new.payload_json::text, 'sha256'), 'hex');
  new.created_at := now();
  return new;
end;
$fn$;

comment on function private.prepare_report_snapshot() is
  'Validates report snapshot scope, adds immutable subject/section/period display labels, and computes the database SHA-256 checksum before insert.';

commit;
