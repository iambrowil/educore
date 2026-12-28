import { PageContainer } from '../components/ui/PageContainer';
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, RefreshCw } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';

interface OfferingOption {
  id: string;
  section_id: string;
  academic_period_id: string;
  learning_area_id: string;
  section: { name: string } | { name: string }[] | null;
  learning_area: { title: string } | { title: string }[] | null;
  academic_period: { label: string } | { label: string }[] | null;
}

interface UploadResult {
  submissionId: string;
  fileSha256: string;
  fileSizeBytes: number;
  extractionStatus: string;
  reviewStatus: string;
  message: string;
}

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export function TeacherEcrUploadPage() {
  const { activeMembership, session, hasPermission } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const [offerings, setOfferings] = useState<OfferingOption[]>([]);
  const [classOfferingId, setClassOfferingId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  const loadOfferings = useCallback(async () => {
    if (!supabase || !schoolId) {
      setOfferings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: queryError } = await supabase
      .from('class_offerings')
      .select(`
        id, section_id, academic_period_id, learning_area_id,
        section:sections!inner(name),
        learning_area:learning_areas!inner(title),
        academic_period:academic_periods!inner(label)
      `)
      .eq('school_id', schoolId)
      .in('status', hasPermission('results.revise') ? ['active', 'locked'] : ['active'])
      .order('created_at', { ascending: false });

    if (queryError) {
      setOfferings([]);
      setError('Could not load your active subject offerings. Check your school membership and assigned teaching load.');
    } else {
      const rows = (data ?? []) as unknown as OfferingOption[];
      setOfferings(rows);
      setClassOfferingId((current) => rows.some((item) => item.id === current) ? current : rows[0]?.id ?? '');
    }
    setLoading(false);
  }, [schoolId, hasPermission]);

  useEffect(() => { void loadOfferings(); }, [loadOfferings]);

  const upload = async () => {
    if (!file || !classOfferingId || !schoolId || !session?.access_token) return;
    if (!file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) {
      setError('Choose a PDF ECR file. Other file types are not accepted.');
      return;
    }
    if (file.size <= 0 || file.size > 20 * 1024 * 1024) {
      setError('The PDF must be larger than 0 bytes and no more than 20 MB.');
      return;
    }

    setUploading(true);
    setError(null);
    setResult(null);
    try {
      const body = new FormData();
      body.append('classOfferingId', classOfferingId);
      body.append('file', file);
      const response = await fetch('/api/teacher/ecr/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'X-EduCore-School-Id': schoolId,
        },
        body,
      });
      const payload = await response.json() as UploadResult & { error?: string };
      if (!response.ok) {
        setError(payload.error || 'The ECR PDF could not be uploaded.');
      } else {
        setResult(payload);
        setFile(null);
      }
    } catch {
      setError('The upload request failed. Check your connection and try again.');
    } finally {
      setUploading(false);
    }
  };

  const canUpload = hasPermission('assessments.manage_assigned') || hasPermission('results.revise');
  if (!canUpload) {
    return <PageContainer><p className="text-sm text-ink-secondary">Your school role does not allow ECR uploads.</p></PageContainer>;
  }

  return (
    <PageContainer width="reading">
      <PageHeader
        kicker="Subject teacher workspace"
        title="Upload completed ECR"
        description="Upload the completed subject ECR PDF. EduCore preserves the original document and queues it for extraction; grades are not published by uploading."
        action={(
          <button type="button" onClick={() => void loadOfferings()} disabled={loading} className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        )}
      />

      <section className="space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
        <label className="block text-sm font-semibold">
          Subject offering
          <select value={classOfferingId} onChange={(event) => setClassOfferingId(event.target.value)} disabled={loading || offerings.length === 0} className="mt-2 min-h-[46px] w-full rounded-lg border border-line bg-canvas px-3 text-sm font-normal">
            {offerings.map((item) => {
              const section = one(item.section)?.name ?? 'Section';
              const subject = one(item.learning_area)?.title ?? 'Subject';
              const period = one(item.academic_period)?.label ?? 'Period';
              return <option key={item.id} value={item.id}>{section} · {subject} · {period}</option>;
            })}
          </select>
        </label>

        <label className="block text-sm font-semibold">
          Completed ECR PDF
          <span className="mt-2 flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-canvas p-5 text-center hover:border-navy">
            <FileUp className="h-8 w-8 text-ink-muted" />
            <span className="text-sm font-medium">{file?.name ?? 'Choose a PDF file'}</span>
            <span className="text-xs font-normal text-ink-muted">PDF only · Maximum 20 MB</span>
            <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void upload()} disabled={uploading || loading || !classOfferingId || !file || !session?.access_token} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-navy px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
            <FileUp className="h-4 w-4" /> {uploading ? 'Uploading…' : 'Upload ECR PDF'}
          </button>
          {file && <button type="button" onClick={() => setFile(null)} className="min-h-[44px] rounded-lg border border-line px-4 text-sm">Remove file</button>}
        </div>
      </section>

      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

      {result && (
        <section role="status" className="space-y-2 rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-5 w-5 text-emerald-700" /> PDF received and stored privately</div>
          <p className="text-sm text-ink-secondary">{result.message}</p>
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <div><dt className="text-ink-muted">Submission ID</dt><dd className="break-all font-mono">{result.submissionId}</dd></div>
            <div><dt className="text-ink-muted">File size</dt><dd>{(result.fileSizeBytes / 1024 / 1024).toFixed(2)} MB</dd></div>
            <div><dt className="text-ink-muted">Extraction state</dt><dd>{result.extractionStatus}</dd></div>
            <div><dt className="text-ink-muted">Review state</dt><dd>{result.reviewStatus}</dd></div>
          </dl>
          <p className="text-xs text-ink-muted">The extraction worker processes queued PDFs only when the school has explicitly enabled external Gemini processing and the required server secrets are configured. Next, open <a href="/teacher/ecr-review" className="font-semibold text-navy underline underline-offset-2">Review ECR</a> to match extracted rows against the enrolled class roster, correct any extraction errors, and submit the ECR for verification. Grades do not enter class consolidation until an authorized reviewer verifies them.</p>
        </section>
      )}

      {!loading && offerings.length === 0 && (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-ink-secondary">No active subject offerings are available to your account.</p>
      )}
    </PageContainer>
  );
}
