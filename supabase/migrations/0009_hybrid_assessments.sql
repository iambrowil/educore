-- EduCore Migration 0009: Hybrid Assessments & Learner Scores
-- Phase 6 & 7 — Supports numerical, descriptive, rubric-based, and competency-based
-- assessment items and scores pinned to an exact published configuration version.
--
-- Pre-flight check: Confirm Migrations 0001–0008 are applied before running this file.

begin;

create table if not exists public.assessment_items (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  class_offering_id   uuid not null,
  config_version_id   uuid not null,
  component_key       text not null check (char_length(btrim(component_key)) between 1 and 60),
  item_code           text not null check (char_length(btrim(item_code)) between 1 and 32),
  title               text not null check (char_length(btrim(title)) between 2 and 140),
  assessment_mode     text not null check (
    assessment_mode in ('numerical', 'descriptive', 'rubric', 'competency')
  ),
  max_score           numeric(10,2) check (max_score is null or max_score > 0),
  rubric_criteria     jsonb not null default '[]'::jsonb,
  competency_code     text,
  administered_date   date,
  sequence_no         integer not null default 1 check (sequence_no >= 1),
  is_archived         boolean not null default false,
  created_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, class_offering_id, item_code),
  foreign key (school_id, class_offering_id)
    references public.class_offerings(school_id, id) on delete restrict,
  foreign key (school_id, config_version_id)
    references public.grading_configuration_versions(school_id, id) on delete restrict
);

create index if not exists idx_assessment_items_offering
  on public.assessment_items (school_id, class_offering_id, component_key, sequence_no);

drop trigger if exists trg_assessment_items_updated_at on public.assessment_items;
create trigger trg_assessment_items_updated_at
  before update on public.assessment_items
  for each row execute function private.set_updated_at();

drop trigger if exists trg_assessment_items_lock_school on public.assessment_items;
create trigger trg_assessment_items_lock_school
  before update on public.assessment_items
  for each row execute function private.prevent_school_id_change();

create table if not exists public.assessment_scores (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  assessment_item_id  uuid not null,
  student_id          uuid not null,
  score_status        text not null default 'recorded' check (
    score_status in ('recorded', 'missing', 'excused', 'exempt')
  ),
  numeric_score       numeric(10,2) check (numeric_score is null or numeric_score >= 0),
  descriptive_value   text,
  rubric_levels_json  jsonb,
  competency_rating   text check (
    competency_rating is null
    or competency_rating in ('beginning', 'developing', 'proficient', 'advanced', 'not_observed')
  ),
  remarks             text not null default '',
  entered_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (school_id, assessment_item_id, student_id),
  foreign key (school_id, assessment_item_id)
    references public.assessment_items(school_id, id) on delete restrict,
  foreign key (school_id, student_id)
    references public.student_profiles(school_id, id) on delete restrict
);

create index if not exists idx_assessment_scores_student
  on public.assessment_scores (school_id, student_id);

-- Enforce numeric upper bound server-side matching assessment_items.max_score.
create or replace function private.validate_assessment_score_bounds()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_max numeric(10,2);
  v_mode text;
begin
  select max_score, assessment_mode into v_max, v_mode
  from public.assessment_items
  where school_id = new.school_id
    and id = new.assessment_item_id;

  if v_mode = 'numerical' and new.score_status = 'recorded' and new.numeric_score is not null then
    if v_max is not null and new.numeric_score > v_max then
      raise exception 'Numeric score (%) exceeds assessment max_score (%).', new.numeric_score, v_max
        using errcode = '22003';
    end if;
  end if;

  if new.score_status in ('missing', 'excused', 'exempt') then
    new.numeric_score := null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_assessment_scores_bounds on public.assessment_scores;
create trigger trg_assessment_scores_bounds
  before insert or update on public.assessment_scores
  for each row execute function private.validate_assessment_score_bounds();

drop trigger if exists trg_assessment_scores_updated_at on public.assessment_scores;
create trigger trg_assessment_scores_updated_at
  before update on public.assessment_scores
  for each row execute function private.set_updated_at();

drop trigger if exists trg_assessment_scores_lock_school on public.assessment_scores;
create trigger trg_assessment_scores_lock_school
  before update on public.assessment_scores
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- Row Level Security (Teachers strictly limited to assigned class offerings)
-- ---------------------------------------------------------------------------
alter table public.assessment_items enable row level security;
alter table public.assessment_scores enable row level security;

create policy assessment_items_select_scoped
  on public.assessment_items for select
  to authenticated
  using (
    private.has_permission(school_id, 'assessments.read_school')
    or private.is_assigned_teacher(school_id, class_offering_id)
  );

create policy assessment_items_write_assigned
  on public.assessment_items for insert
  to authenticated
  with check (
    private.has_permission(school_id, 'assessments.manage_assigned')
    and private.is_assigned_teacher(school_id, class_offering_id)
  );

create policy assessment_items_update_assigned
  on public.assessment_items for update
  to authenticated
  using (
    private.has_permission(school_id, 'assessments.manage_assigned')
    and private.is_assigned_teacher(school_id, class_offering_id)
  )
  with check (
    private.has_permission(school_id, 'assessments.manage_assigned')
    and private.is_assigned_teacher(school_id, class_offering_id)
  );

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
    or private.is_student_self(school_id, student_id)
    or private.is_authorized_guardian(school_id, student_id)
  );

create policy assessment_scores_write_assigned
  on public.assessment_scores for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.assessment_items ai
      where ai.school_id = assessment_scores.school_id
        and ai.id = assessment_scores.assessment_item_id
        and private.has_permission(ai.school_id, 'assessments.manage_assigned')
        and private.is_assigned_teacher(ai.school_id, ai.class_offering_id)
    )
  );

create policy assessment_scores_update_assigned
  on public.assessment_scores for update
  to authenticated
  using (
    exists (
      select 1
      from public.assessment_items ai
      where ai.school_id = assessment_scores.school_id
        and ai.id = assessment_scores.assessment_item_id
        and private.has_permission(ai.school_id, 'assessments.manage_assigned')
        and private.is_assigned_teacher(ai.school_id, ai.class_offering_id)
    )
  )
  with check (
    exists (
      select 1
      from public.assessment_items ai
      where ai.school_id = assessment_scores.school_id
        and ai.id = assessment_scores.assessment_item_id
        and private.has_permission(ai.school_id, 'assessments.manage_assigned')
        and private.is_assigned_teacher(ai.school_id, ai.class_offering_id)
    )
  );

commit;
