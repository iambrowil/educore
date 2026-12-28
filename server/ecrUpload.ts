import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export const MAX_ECR_PDF_BYTES = 20 * 1024 * 1024;
export const ECR_STORAGE_BUCKET = 'ecr-documents';

export class EcrUploadError extends Error {
  constructor(message: string, public readonly statusCode = 400) {
    super(message);
    this.name = 'EcrUploadError';
  }
}

export interface StoreEcrPdfInput {
  adminClient: SupabaseClient;
  schoolId: string;
  classOfferingId: string;
  uploadedBy: string;
  originalFileName: string;
  buffer: Buffer;
}

export interface StoreEcrPdfResult {
  submissionId: string;
  fileSha256: string;
  fileSizeBytes: number;
  extractionStatus: 'queued';
  reviewStatus: 'processing';
}

/** Validate PDF signature and store the original bytes privately before creating its intake record. */
export async function storeEcrPdf(input: StoreEcrPdfInput): Promise<StoreEcrPdfResult> {
  const { adminClient, schoolId, classOfferingId, uploadedBy, buffer } = input;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new EcrUploadError('Attach a non-empty PDF file.');
  }
  if (buffer.length > MAX_ECR_PDF_BYTES) {
    throw new EcrUploadError('The ECR PDF exceeds the 20 MB upload limit.', 413);
  }
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new EcrUploadError('The uploaded file does not have a valid PDF signature.');
  }

  const fileSha256 = createHash('sha256').update(buffer).digest('hex');
  const submissionId = randomUUID();
  const safeName = input.originalFileName
    .normalize('NFKC')
    .replace(/[\/\\]/g, '_')
    .replace(/[\x00-\x1f\x7f]/g, '_')
    .replace(/[^\p{L}\p{N}._() -]/gu, '_')
    .trim()
    .slice(0, 255) || 'subject-ecr.pdf';
  const storagePath = schoolId + '/' + classOfferingId + '/' + submissionId + '.pdf';

  const { error: storageError } = await adminClient.storage
    .from(ECR_STORAGE_BUCKET)
    .upload(storagePath, buffer, {
      contentType: 'application/pdf',
      cacheControl: '0',
      upsert: false,
    });

  if (storageError) {
    throw new EcrUploadError('The original PDF could not be stored securely. Check the private ECR storage bucket configuration.', 503);
  }

  const { error: insertError } = await adminClient
    .from('ecr_submissions')
    .insert({
      id: submissionId,
      school_id: schoolId,
      class_offering_id: classOfferingId,
      uploaded_by: uploadedBy,
      storage_bucket: ECR_STORAGE_BUCKET,
      storage_path: storagePath,
      original_file_name: safeName,
      file_sha256: fileSha256,
      file_size_bytes: buffer.length,
      extraction_status: 'queued',
      review_status: 'processing',
    });

  if (insertError) {
    await adminClient.storage.from(ECR_STORAGE_BUCKET).remove([storagePath]);
    if (insertError.code === '23505') {
      throw new EcrUploadError('This exact PDF has already been uploaded for the selected subject offering.', 409);
    }
    throw new EcrUploadError('The PDF was stored but its intake record could not be created. The temporary file was removed; please retry.', 503);
  }

  return {
    submissionId,
    fileSha256,
    fileSizeBytes: buffer.length,
    extractionStatus: 'queued',
    reviewStatus: 'processing',
  };
}
