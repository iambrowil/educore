import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const upload = vi.fn();
vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args), storage: { from: () => ({ upload }) } },
}));

import { parseRosterText } from './rosterParser';
import { approveRosterImport, fetchRosterRows, ROSTER_NOT_INSTALLED, saveRosterDraft } from './rosterImportService';

const source = 'Dela Cruz, Juan D.';
const draft = {
  schoolId: 'school', schoolYearId: 'year', gradeLevelId: 'grade', sectionId: 'section',
  format: 'surname-first' as const, sourceText: source,
  rows: parseRosterText(source, 'surname-first'), pdf: null,
};

describe('roster import service', () => {
  beforeEach(() => { rpc.mockReset(); upload.mockReset(); });

  it('saves a draft through the draft RPC only, never an enrollment RPC', async () => {
    rpc.mockResolvedValue({ data: 'batch', error: null });
    expect(await saveRosterDraft(draft)).toEqual({ ok: true, data: { id: 'batch' } });
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['create_roster_import']);
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_source_kind: 'paste', p_source_text: source,
      p_rows: [{ line_number: 1, source_line: source, last_name: 'Dela Cruz' }],
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('keeps the draft and reports when the PDF upload fails', async () => {
    rpc.mockResolvedValue({ data: 'batch', error: null });
    upload.mockResolvedValue({ error: { message: 'denied' } });
    const result = await saveRosterDraft({ ...draft, pdf: { name: 'r.pdf', data: new ArrayBuffer(4), sha256: 'a'.repeat(64) } });
    expect(result).toEqual({ ok: true, data: { id: 'batch', fileError: 'denied' } });
    expect(upload.mock.calls[0][0]).toBe(`school/batch/${'a'.repeat(64)}.pdf`);
  });

  it('loads roster rows through the role-aware redaction RPC', async () => {
    const rows = [{ id: 'row', student_number: null, existing_student_id: null }];
    rpc.mockResolvedValue({ data: rows, error: null });
    expect(await fetchRosterRows('batch')).toEqual({ ok: true, data: rows });
    expect(rpc.mock.calls[0]).toEqual(['get_roster_import_rows', { p_batch_id: 'batch' }]);
  });

  it('explains a missing migration instead of leaking a database error', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    expect(await approveRosterImport('batch')).toEqual({ ok: false, error: ROSTER_NOT_INSTALLED });
  });
});
