-- EduCore Integrity Test 0010: Template Mapping Cell Uniqueness
-- Run AFTER Migration 0017 on a dedicated non-production Supabase project.

begin;

do $$
declare
  v_index_exists boolean;
begin
  select exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and indexname = 'uq_template_mapping_cell'
      and indexdef ilike '%UNIQUE%'
  ) into v_index_exists;

  if not v_index_exists then
    raise exception 'FAIL: template mapping cell identity must be unique per stored template version.';
  end if;

  raise notice 'PASS: one reviewed mapping is permitted per worksheet cell and template version.';
end;
$$;

rollback;
