-- EduCore Migration 0017: Stable Template Mapping Identity
-- Each detected worksheet cell has one mapping row per stored template version.

begin;

create unique index if not exists uq_template_mapping_cell
  on public.template_interpretation_mappings
    (school_id, template_version_id, sheet_name, row_number, column_letter);

commit;
