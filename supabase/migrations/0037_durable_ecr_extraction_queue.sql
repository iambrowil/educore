-- EduCore Migration 0037: durable ECR extraction job claiming
-- The worker claims queued or abandoned jobs with SKIP LOCKED. Only service_role
-- can claim work; client users cannot invoke this internal queue operation.

begin;

alter table public.ecr_submissions
  add column if not exists processing_attempts smallint not null default 0
    check (processing_attempts between 0 and 5),
  add column if not exists processing_started_at timestamptz,
  add column if not exists last_error text not null default '';

create or replace function public.claim_next_ecr_extraction_job()
returns table (
  submission_id uuid,
  school_id uuid,
  class_offering_id uuid,
  uploaded_by uuid,
  storage_bucket text,
  storage_path text,
  original_file_name text,
  processing_attempts smallint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_job public.ecr_submissions%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the trusted extraction worker may claim ECR jobs.' using errcode = '42501';
  end if;

  update public.ecr_submissions s
  set extraction_status = 'failed',
      review_status = 'returned',
      last_error = 'The extraction worker stopped before completing after the retry limit.'
  where s.extraction_status = 'processing'
    and s.processing_started_at < now() - interval '15 minutes'
    and s.processing_attempts >= 3;

  select s.* into v_job
  from public.ecr_submissions s
  where (
      s.extraction_status = 'queued'
      or (
        s.extraction_status = 'processing'
        and s.processing_started_at < now() - interval '15 minutes'
      )
    )
    and s.processing_attempts < 3
  order by s.created_at asc
  for update skip locked
  limit 1;

  if not found then
    return;
  end if;

  update public.ecr_submissions s
  set extraction_status = 'processing',
      review_status = 'processing',
      processing_attempts = s.processing_attempts + 1,
      processing_started_at = now(),
      last_error = ''
  where s.id = v_job.id
  returning s.* into v_job;

  return query select
    v_job.id,
    v_job.school_id,
    v_job.class_offering_id,
    v_job.uploaded_by,
    v_job.storage_bucket,
    v_job.storage_path,
    v_job.original_file_name,
    v_job.processing_attempts;
end;
$fn$;

revoke all on function public.claim_next_ecr_extraction_job() from public, anon, authenticated;
grant execute on function public.claim_next_ecr_extraction_job() to service_role;

commit;
