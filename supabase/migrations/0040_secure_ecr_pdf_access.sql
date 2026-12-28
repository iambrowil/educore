-- EduCore Migration 0040: secure access to original ECR PDFs
-- Clients never receive service-role credentials or direct bucket access. The API
-- creates short-lived signed URLs only after this caller-scoped authorization RPC.

begin;

create or replace function public.get_ecr_submission_file_access(
  p_submission_id uuid
)
returns table (
  storage_bucket text,
  storage_path text,
  original_file_name text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_submission public.ecr_submissions%rowtype;
  v_offering public.class_offerings%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  select * into v_submission
  from public.ecr_submissions
  where id = p_submission_id;

  if not found then
    raise exception 'ECR submission was not found.' using errcode = 'P0002';
  end if;

  select * into v_offering
  from public.class_offerings
  where school_id = v_submission.school_id
    and id = v_submission.class_offering_id;

  if not found then
    raise exception 'Subject offering was not found.' using errcode = 'P0002';
  end if;

  if not (
    private.has_permission(v_submission.school_id, 'results.read_school')
    or private.has_permission(v_submission.school_id, 'results.finalize')
    or private.has_permission(v_submission.school_id, 'results.revise')
    or private.is_ecr_subject_editor(v_submission.school_id, v_submission.class_offering_id)
    or (
      private.has_permission(v_submission.school_id, 'results.read_advisory')
      and private.is_section_adviser(v_submission.school_id, v_offering.section_id)
    )
  ) then
    raise exception 'You are not authorized to access this original ECR PDF.' using errcode = '42501';
  end if;

  return query select v_submission.storage_bucket, v_submission.storage_path, v_submission.original_file_name;
end;
$fn$;

revoke all on function public.get_ecr_submission_file_access(uuid) from public, anon;
grant execute on function public.get_ecr_submission_file_access(uuid) to authenticated;

drop function if exists public.get_adviser_ecr_submission_files(uuid, uuid, uuid);

create or replace function public.get_adviser_ecr_submission_files(
  p_school_id uuid,
  p_section_id uuid,
  p_academic_period_id uuid
)
returns table (
  class_offering_id uuid,
  subject_title text,
  submission_id uuid,
  original_file_name text,
  review_status text,
  extraction_status text,
  verified_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if not (
    private.has_permission(p_school_id, 'results.read_school')
    or private.has_permission(p_school_id, 'results.finalize')
    or private.has_permission(p_school_id, 'results.revise')
    or (
      private.has_permission(p_school_id, 'results.read_advisory')
      and private.is_section_adviser(p_school_id, p_section_id)
    )
  ) then
    raise exception 'You are not authorized to view this section ECR list.' using errcode = '42501';
  end if;

  return query
  select
    co.id,
    la.title,
    es.id,
    es.original_file_name,
    es.review_status,
    es.extraction_status,
    es.verified_at
  from public.ecr_submissions es
  join public.class_offerings co
    on co.school_id = es.school_id and co.id = es.class_offering_id
  join public.learning_areas la
    on la.school_id = co.school_id and la.id = co.learning_area_id
  where es.school_id = p_school_id
    and co.section_id = p_section_id
    and co.academic_period_id = p_academic_period_id
    and es.review_status <> 'superseded'
  order by la.title, es.created_at desc;
end;
$fn$;

revoke all on function public.get_adviser_ecr_submission_files(uuid,uuid,uuid) from public, anon;
grant execute on function public.get_adviser_ecr_submission_files(uuid,uuid,uuid) to authenticated;

commit;
