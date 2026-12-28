import { PageContainer } from '../components/ui/PageContainer';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileSpreadsheet, RefreshCw, Upload } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { InspectionReportView } from '../features/templates/components/InspectionReportView';
import { TemplateInterpretationPanel } from '../features/templates/components/TemplateInterpretationPanel';
import {
  extractTemplateFieldErrors,
  templateMetadataSchema,
} from '../features/templates/templateSchemas';
import {
  fetchSchoolTemplates,
  inspectWorkbookFile,
  saveTemplateToSupabase,
} from '../features/templates/templateService';
import type {
  AssessmentApproach,
  SavedTemplateRecord,
  SavedTemplateVersionRecord,
  TemplateInspectionReport,
} from '../features/templates/templateTypes';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function TemplateLabPage() {
  const { isConfigured, activeMembership, user, hasPermission } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [report, setReport] = useState<TemplateInspectionReport | null>(null);
  const [savedTemplateVersionId, setSavedTemplateVersionId] = useState<string | null>(null);

  const [templateCode, setTemplateCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [approach, setApproach] = useState<AssessmentApproach>('numerical');
  const [metaErrors, setMetaErrors] = useState<Record<string, string>>({});
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [templates, setTemplates] = useState<SavedTemplateRecord[]>([]);
  const [versions, setVersions] = useState<SavedTemplateVersionRecord[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const schoolId = activeMembership?.school_id ?? null;
  const isLive = isConfigured && Boolean(activeMembership) && Boolean(user);
  const canManageTemplates = hasPermission('templates.manage');

  const loadTemplates = useCallback(async () => {
    if (!isLive || !schoolId) {
      setTemplates([]);
      setVersions([]);
      setListError(null);
      return;
    }

    setIsLoadingList(true);
    setListError(null);
    const result = await fetchSchoolTemplates(schoolId);
    setIsLoadingList(false);

    if (!result.ok || !result.data) {
      setListError(result.error ?? 'Could not load saved templates.');
      return;
    }

    setTemplates(result.data.templates);
    setVersions(result.data.versions);
  }, [isLive, schoolId]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const handleChooseFile = (file: File | null) => {
    setInspectError(null);
    setSaveNotice(null);
    setMetaErrors({});
    setReport(null);
    setSavedTemplateVersionId(null);
    setSelectedFile(file);
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    handleChooseFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    handleChooseFile(file);
  };

  const handleInspect = async () => {
    if (isLive && !canManageTemplates) {
      setInspectError('Your school role does not include templates.manage. Ask a school administrator for access.');
      return;
    }

    if (!selectedFile) {
      setInspectError('Select a macro-free .xlsx workbook first.');
      return;
    }

    setInspectError(null);
    setSaveNotice(null);
    setIsInspecting(true);
    const result = await inspectWorkbookFile(selectedFile, schoolId ?? undefined);
    setIsInspecting(false);

    if (!result.ok || !result.data) {
      setInspectError(result.error ?? 'Could not inspect workbook.');
      return;
    }

    setReport(result.data);
    setSavedTemplateVersionId(null);
  };

  const handleSaveTemplate = async (event: FormEvent) => {
    event.preventDefault();
    setMetaErrors({});
    setSaveNotice(null);

    const parsed = templateMetadataSchema.safeParse({
      template_code: templateCode,
      title,
      description,
      assessment_approach: approach,
    });

    if (!parsed.success) {
      setMetaErrors(extractTemplateFieldErrors(parsed.error));
      return;
    }

    if (!report || !selectedFile) {
      setMetaErrors({ form: 'Inspect a valid .xlsx workbook before saving a template version.' });
      return;
    }

    if (report.inspection_status === 'rejected' || report.macro_detected) {
      setMetaErrors({ form: 'Rejected workbooks containing macros cannot be saved.' });
      return;
    }

    if (!isLive || !schoolId || !user) {
      setSaveNotice(
        'Metadata and inspection passed validation. Connect Supabase with Migration 0007 and sign in to store this version inside the private educore-templates bucket.',
      );
      return;
    }

    setIsSaving(true);
    const result = await saveTemplateToSupabase({
      schoolId,
      userId: user.id,
      metadata: parsed.data,
      file: selectedFile,
      report,
    });
    setIsSaving(false);

    if (!result.ok) {
      setMetaErrors({ form: result.error ?? 'Could not save template version.' });
      return;
    }

    setSavedTemplateVersionId(result.data?.versionId ?? null);
    setSaveNotice('Template version uploaded to private storage and inspection snapshot saved.');
    setTemplateCode('');
    setTitle('');
    setDescription('');
    await loadTemplates();
  };

  const getTemplateTitle = (templateId: string) =>
    templates.find((t) => t.id === templateId)?.title ?? 'Template';

  return (
    <PageContainer spacing="loose">
      <PageHeader
        kicker="Template Lab · Phase 3"
        title="Excel Template Lab"
        description="Inspect uploaded .xlsx grading workbooks read-only to detect worksheets, hidden sheets, merged ranges, headers, formulas, and SHA-256 checksums. Macros and formulas are never executed."
        action={
          isLive ? (
            <button
              type="button"
              onClick={() => void loadTemplates()}
              disabled={isLoadingList}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isLoadingList ? 'animate-spin' : ''}`} />
              <span>{isLoadingList ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          ) : undefined
        }
      />

      <section className="space-y-4 rounded-lg border border-line bg-surface px-5 py-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">ECR setup workflow</p>
          <h2 className="mt-1 text-base font-semibold text-ink">From Excel workbook to an approved grading configuration</h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ink-secondary">
            EduCore does not publish an uploaded spreadsheet straight into student records. It inspects the workbook, lets an authorized staff member review column mappings, and turns those mappings into a proposed grading-configuration draft.
          </p>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['1', 'Inspect', 'Upload a blank or anonymized .xlsx file. Workbook formulas are inspected, never executed.'],
            ['2', 'Map', 'Review detected headers and correct every uncertain column mapping.'],
            ['3', 'Configure', 'Generate a proposed grading draft, then confirm weights and computation rules.'],
            ['4', 'Approve', 'Submit for independent review. Only an approved and published configuration can be used officially.'],
          ].map(([number, heading, detail]) => (
            <li key={number} className="min-w-0 border-l-2 border-navy/30 pl-3">
              <span className="text-xs font-semibold text-navy">STEP {number}</span>
              <h3 className="mt-1 text-sm font-semibold text-ink">{heading}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{detail}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/grading-configurations"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-navy px-4 text-xs font-medium text-white hover:bg-navy-hover"
          >
            Continue to grading configurations
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link to="/admin" className="text-xs font-medium text-navy underline underline-offset-2">Back to school workspace</Link>
        </div>
      </section>

      {!isLive && (
        <section
          aria-label="Storage status"
          className="rounded-lg border border-line bg-surface px-5 py-4 text-sm leading-relaxed text-ink-secondary"
        >
          <p className="font-medium text-ink">
            Read-only inspection is live · Private storage not connected yet
          </p>
          <p className="mt-1">
            You can upload a blank or synthetic <span className="font-mono text-xs text-ink">.xlsx</span> workbook right now to run server-side inspection in memory (nothing is written to disk). Saving versions to the private <span className="font-mono text-xs text-ink">educore-templates</span> bucket activates after Migration 0007 is applied and Supabase auth is connected.
          </p>
        </section>
      )}

      {isLive && !canManageTemplates && (
        <section className="rounded-lg border border-line bg-surface px-5 py-3.5 text-sm text-ink-secondary">
          Read-only view. Uploading or saving new template versions requires the{' '}
          <span className="font-mono text-xs text-ink">templates.manage</span> permission (enforced by PostgreSQL RLS and Storage policies).
        </section>
      )}

      {/* Upload + Metadata */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">1. Inspect Workbook (.xlsx)</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Upload blank or anonymized template files only (no real student personal data). Max 10 MB. Legacy <span className="font-mono">.xls</span>, <span className="font-mono">.xlsm</span>, and <span className="font-mono">.xlsb</span> files are rejected.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`mt-4 rounded-lg border border-dashed p-6 text-center transition-colors ${
              isDragging
                ? 'border-navy bg-surface-muted/70'
                : 'border-line-strong bg-surface-muted/30'
            }`}
          >
            <FileSpreadsheet className="mx-auto h-7 w-7 text-navy" />
            <p className="mt-3 text-sm font-medium text-ink">
              {selectedFile ? selectedFile.name : 'Choose an .xlsx grading workbook'}
            </p>
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              {selectedFile
                ? `${formatBytes(selectedFile.size)} · Ready for read-only inspection`
                : 'Drag and drop here, or browse from your tablet or computer'}
            </p>

            <input
              ref={fileInputRef}
              id="template-file-input"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileInput}
              className="sr-only"
            />
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                <Upload className="h-4 w-4" />
                <span>{selectedFile ? 'Change file' : 'Select .xlsx file'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleInspect()}
                disabled={!selectedFile || isInspecting || (isLive && !canManageTemplates)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
              >
                {isInspecting ? 'Inspecting…' : 'Inspect Workbook'}
              </button>
            </div>
          </div>

          {inspectError && (
            <p role="alert" className="mt-3 text-xs font-medium text-blocked">
              {inspectError}
            </p>
          )}
        </section>

        {/* Save Metadata Form */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">2. Template Metadata &amp; Versioning</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Uploaded workbooks are structural inputs only—never automatically active grading rules.
          </p>

          <form onSubmit={handleSaveTemplate} noValidate className="mt-4 space-y-3.5">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="tpl-code" className="block text-xs font-medium text-ink">
                  Template code
                </label>
                <input
                  id="tpl-code"
                  type="text"
                  value={templateCode}
                  onChange={(e) => setTemplateCode(e.target.value)}
                  placeholder="ECR_JHS_2026"
                  disabled={isLive && !canManageTemplates}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 font-mono text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {metaErrors.template_code && (
                  <p className="mt-1 text-xs text-blocked">{metaErrors.template_code}</p>
                )}
              </div>

              <div>
                <label htmlFor="tpl-approach" className="block text-xs font-medium text-ink">
                  Assessment approach
                </label>
                <select
                  id="tpl-approach"
                  value={approach}
                  onChange={(e) => setApproach(e.target.value as AssessmentApproach)}
                  disabled={isLive && !canManageTemplates}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                >
                  <option value="numerical">Numerical</option>
                  <option value="descriptive">Descriptive</option>
                  <option value="rubric">Rubric-based</option>
                  <option value="competency">Competency-based</option>
                  <option value="hybrid">Hybrid</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="tpl-title" className="block text-xs font-medium text-ink">
                Template title
              </label>
              <input
                id="tpl-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Grade 7 Electronic Class Record"
                disabled={isLive && !canManageTemplates}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
              {metaErrors.title && (
                <p className="mt-1 text-xs text-blocked">{metaErrors.title}</p>
              )}
            </div>

            <div>
              <label htmlFor="tpl-desc" className="block text-xs font-medium text-ink">
                Notes (optional)
              </label>
              <input
                id="tpl-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Source issuance or template revision notes"
                disabled={isLive && !canManageTemplates}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
            </div>

            {metaErrors.form && (
              <p role="alert" className="text-xs font-medium text-blocked">{metaErrors.form}</p>
            )}
            {saveNotice && (
              <p role="status" className="text-xs font-medium text-verified">{saveNotice}</p>
            )}

            <button
              type="submit"
              disabled={isSaving || (isLive && !canManageTemplates)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
            >
              {isSaving
                ? 'Uploading…'
                : isLive
                  ? 'Save Version to Private Storage'
                  : 'Validate Template Metadata'}
            </button>
          </form>
        </section>
      </div>

      {/* Inspection Output + Phase 4 Deterministic Interpretation */}
      {report && (
        <>
          <InspectionReportView report={report} />
          {report.inspection_status === 'inspected' && (
            <TemplateInterpretationPanel key={report.sha256_checksum} report={report} schoolId={schoolId} userId={user?.id} templateVersionId={savedTemplateVersionId} canManage={canManageTemplates} />
          )}
        </>
      )}

      {/* Stored Versions Table */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">
            Stored Template Versions ({versions.length})
          </h2>
        </div>

        {listError && (
          <p role="alert" className="px-5 py-4 text-sm font-medium text-blocked">
            {listError}
          </p>
        )}

        {versions.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">
            {isLive
              ? 'No template versions uploaded yet for this school.'
              : 'No stored versions shown while Supabase is disconnected.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Template</th>
                  <th className="px-5 py-3">Version</th>
                  <th className="px-5 py-3">File</th>
                  <th className="px-5 py-3">Sheets / Formulas</th>
                  <th className="px-5 py-3">SHA-256 Prefix</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {versions.map((ver) => (
                  <tr key={ver.id}>
                    <td className="px-5 py-3 font-medium text-ink">
                      {getTemplateTitle(ver.template_id)}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-ink-muted tabular-nums">
                      v{ver.version_number}
                    </td>
                    <td className="px-5 py-3 text-ink-secondary">
                      {ver.original_filename}{' '}
                      <span className="font-mono text-xs text-ink-muted tabular-nums">
                        ({formatBytes(ver.file_size_bytes)})
                      </span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-ink-secondary tabular-nums">
                      {ver.sheet_count} / {ver.formula_count}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-ink-muted tabular-nums">
                      {ver.sha256_checksum.slice(0, 12)}…
                    </td>
                    <td className="px-5 py-3 text-xs capitalize text-ink-secondary">
                      {ver.inspection_status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PageContainer>
  );
}
