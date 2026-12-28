import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { EcrUploadError, storeEcrPdf } from './ecrUpload.ts';

function makeAdminClient(insertError: { code?: string } | null = null) {
  const uploaded: string[] = [];
  const removed: string[] = [];
  const upload = vi.fn(async (path: string) => {
    uploaded.push(path);
    return { data: { path }, error: null };
  });
  const remove = vi.fn(async (paths: string[]) => {
    removed.push(...paths);
    return { data: paths.map((name) => ({ name })), error: null };
  });
  const insert = vi.fn(async () => ({ data: null, error: insertError }));

  const client = {
    storage: { from: () => ({ upload, remove }) },
    from: () => ({ insert }),
  } as unknown as SupabaseClient;

  return { client, uploaded, removed, upload, remove, insert };
}

const validPdf = Buffer.from('%PDF-1.7\nminimal fixture');

describe('storeEcrPdf', () => {
  it('stores a PDF privately and creates a queued intake record', async () => {
    const mock = makeAdminClient();
    const result = await storeEcrPdf({
      adminClient: mock.client,
      schoolId: '11111111-1111-4111-8111-111111111111',
      classOfferingId: '22222222-2222-4222-8222-222222222222',
      uploadedBy: '33333333-3333-4333-8333-333333333333',
      originalFileName: 'Class Record.pdf',
      buffer: validPdf,
    });

    expect(result.extractionStatus).toBe('queued');
    expect(result.reviewStatus).toBe('processing');
    expect(result.fileSizeBytes).toBe(validPdf.length);
    expect(result.fileSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(mock.upload).toHaveBeenCalledOnce();
    expect(mock.insert).toHaveBeenCalledOnce();
    expect(mock.removed).toHaveLength(0);
  });

  it('rejects non-PDF bytes before storage is touched', async () => {
    const mock = makeAdminClient();
    await expect(storeEcrPdf({
      adminClient: mock.client,
      schoolId: '11111111-1111-4111-8111-111111111111',
      classOfferingId: '22222222-2222-4222-8222-222222222222',
      uploadedBy: '33333333-3333-4333-8333-333333333333',
      originalFileName: 'not-a-pdf.pdf',
      buffer: Buffer.from('not a pdf'),
    })).rejects.toBeInstanceOf(EcrUploadError);

    expect(mock.upload).not.toHaveBeenCalled();
    expect(mock.insert).not.toHaveBeenCalled();
  });

  it('removes the private object when the intake row cannot be created', async () => {
    const mock = makeAdminClient({ code: '23505' });
    await expect(storeEcrPdf({
      adminClient: mock.client,
      schoolId: '11111111-1111-4111-8111-111111111111',
      classOfferingId: '22222222-2222-4222-8222-222222222222',
      uploadedBy: '33333333-3333-4333-8333-333333333333',
      originalFileName: 'duplicate.pdf',
      buffer: validPdf,
    })).rejects.toMatchObject({ statusCode: 409 });

    expect(mock.upload).toHaveBeenCalledOnce();
    expect(mock.insert).toHaveBeenCalledOnce();
    expect(mock.remove).toHaveBeenCalledOnce();
    expect(mock.removed).toHaveLength(1);
  });
});
