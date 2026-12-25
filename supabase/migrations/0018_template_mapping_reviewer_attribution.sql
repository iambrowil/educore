-- EduCore Migration 0018: Bind Template Mapping Review Attribution to Authenticated User
-- Prevent clients from writing another profile's ID into reviewed_by.

begin;

create or replace function private.enforce_template_mapping_reviewer()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'An authenticated school user must review template mappings.'
      using errcode = '42501';
  end if;

  if new.reviewed_by is distinct from auth.uid() then
    raise exception 'Template mapping reviewer must match the authenticated user.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_template_mapping_reviewer on public.template_interpretation_mappings;
create trigger trg_template_mapping_reviewer
  before insert or update on public.template_interpretation_mappings
  for each row execute function private.enforce_template_mapping_reviewer();

commit;
