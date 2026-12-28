import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  new URL('../supabase/migrations/0041_ecr_review_rls_boundary.sql', import.meta.url),
  'utf8',
);

function policyBody(name: string) {
  const match = migration.match(
    new RegExp(`create policy ${name}[\\s\\S]*?\\n  \\\); `, 'i'),
  );
  return match?.[0] ?? '';
}

describe('PDF ECR review RLS boundary migration', () => {
  it('allows authorized revisers to read the review submission data', () => {
    expect(migration).toContain("private.has_permission(school_id, 'results.revise')");
    expect(migration).toContain('private.is_ecr_subject_editor');
  });

  it('does not grant advisers direct access to raw extracted rows or submission internals', () => {
    expect(migration).not.toContain('results.read_advisory');
    expect(migration).not.toContain('private.is_section_adviser');
    expect(migration).toContain('drop policy if exists ecr_submissions_select_scoped');
    expect(migration).toContain('drop policy if exists ecr_extracted_rows_select_scoped');
  });

  it('keeps extraction-row access tied to a school-scoped submission and subject editor', () => {
    expect(migration).toMatch(/s\.school_id = ecr_extracted_rows\.school_id/);
    expect(migration).toMatch(/s\.id = ecr_extracted_rows\.submission_id/);
    expect(migration).toMatch(/private\.is_ecr_subject_editor\(s\.school_id, s\.class_offering_id\)/);
  });
});
