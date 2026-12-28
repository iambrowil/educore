-- Migration 0037 structural regression checks.
-- Run only after migrations 0001-0037 in a disposable non-production database.

begin;

do $$
declare
  v_definition text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'ecr_submissions'
      and column_name = 'processing_attempts'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'ecr_submissions'
      and column_name = 'processing_started_at'
  ) then
    raise exception 'Durable ECR processing lease columns are required.';
  end if;

  if to_regprocedure('public.claim_next_ecr_extraction_job()') is null then
    raise exception 'The ECR extraction claim function is required.';
  end if;

  v_definition := pg_get_functiondef(to_regprocedure('public.claim_next_ecr_extraction_job()'));
  if v_definition not ilike '%for update skip locked%'
     or v_definition not ilike '%service_role%'
     or v_definition not ilike '%processing_attempts%' then
    raise exception 'ECR job claiming must be concurrency-safe and restricted to the service role.';
  end if;

  if has_function_privilege('authenticated', 'public.claim_next_ecr_extraction_job()', 'EXECUTE') then
    raise exception 'Authenticated clients must not claim internal ECR extraction jobs.';
  end if;
end;
$$;

rollback;
