import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GraduationCap,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  AlertTriangle,
} from 'lucide-react';
import {
  ECR_PRESETS,
  GRADE_LEVEL_OPTIONS,
  detectEcrTraitsFromReport,
  formatCalendarFormat,
  formatWeightsSummary,
  type EcrCalendarFormat,
  type EcrTemplateAssignment,
  type EcrTemplateAttachmentMeta,
} from '../../features/school/ecrTemplateTypes';
import {
  MAX_INLINE_XLSX_BYTES,
  deleteEcrTemplate,
  downloadDataUrlFile,
  loadSchoolEcrTemplates,
  setEcrTemplateStatus,
  upsertEcrTemplate,
} from '../../features/school/ecrTemplateStorage';
import { inspectWorkbookFile } from '../../features/templates/templateService';
import type { TemplateInspectionReport } from '../../features/templates/templateTypes';

interface EcrTemplatesPanelProps {
  schoolSlug: string;
  activeSchoolYear: string;
  actorName: string;
  onActiveCountChange?: (count: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export function EcrTemplatesPanel({
  schoolSlug,
  activeSchoolYear,
  actorName,
  onActiveCountChange,
}: EcrTemplatesPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [templates, setTemplates] = useState<EcrTemplateAssignment[]>(() =>
    loadSchoolEcrTemplates(schoolSlug),
  );
  const [filter, setFilter] = useState<'active' | 'archived' | 'all'>('active');

  // Form state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [report, setReport] = useState<TemplateInspectionReport | null>(null);
  const [traitHint, setTraitHint] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [subjectArea, setSubjectArea] = useState('Mathematics');
  const [gradeLevel, setGradeLevel] = useState('Grade 7');
  const [calendarFormat, setCalendarFormat] = useState<EcrCalendarFormat>('three_term');
  const [schoolYear, setSchoolYear] = useState(activeSchoolYear);
  const [memoReference, setMemoReference] = useState('SY 2026–2027 · DepEd Order No. 015, s. 2026');
  const [passingThreshold, setPassingThreshold] = useState(75);
  const [wwWeight, setWwWeight] = useState(40);
  const [ptWeight, setPtWeight] = useState(40);
  const [examWeight, setExamWeight] = useState(20);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const totalWeight = wwWeight + ptWeight + examWeight;

  const applyPreset = (presetId: string) => {
    const preset = ECR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setWwWeight(preset.weights.writtenWork);
    setPtWeight(preset.weights.performanceTask);
    setExamWeight(preset.weights.exam);
    setCalendarFormat(preset.calendarFormat);
    setSubjectArea(preset.subjectHint);
    if (!title.trim()) {
      setTitle(`${preset.label} ECR (${schoolYear})`);
    }
    setMemoReference(preset.memoHint);
    setErrorMsg(null);
    setSuccessMsg(`Loaded editable "${preset.label}" preset (${formatWeightsSummary(preset.weights)}).`);
  };

  const inspectFile = async (file: File) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setTraitHint(null);
    setReport(null);
    setSelectedFile(file);

    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xls') || lower.endsWith('.xlsm') || lower.endsWith('.xlsb')) {
      setErrorMsg(
        'Legacy .xls or macro-enabled .xlsm files are blocked for security. Open this ECR in Excel, click File → Save As → Excel Workbook (.xlsx), then upload it here.',
      );
      return;
    }

    setIsInspecting(true);
    const res = await inspectWorkbookFile(file);
    setIsInspecting(false);

    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? 'Could not inspect this .xlsx workbook.');
      return;
    }

    setReport(res.data);
    if (res.data.inspection_status === 'inspected') {
      const traits = detectEcrTraitsFromReport(res.data);
      setCalendarFormat(traits.calendarFormat);
      setTraitHint(traits.summaryHint);
      if (!title.trim()) {
        const cleanBase = file.name.replace(/\.xlsx$/i, '').replace(/[_-]+/g, ' ').trim();
        setTitle(cleanBase.slice(0, 64));
      }
      setSuccessMsg(`Inspected "${file.name}" cleanly (${res.data.sheet_count} sheets, ${res.data.formula_count} formulas read-only).`);
    } else {
      setErrorMsg('Workbook was rejected because it contains embedded macros or unsafe elements.');
    }
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void inspectFile(file);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void inspectFile(file);
  };

  const handlePublish = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!subjectArea.trim()) {
      setErrorMsg('Enter the subject or learning area for this ECR template.');
      return;
    }
    if (!gradeLevel.trim()) {
      setErrorMsg('Select or enter the grade level for this ECR template.');
      return;
    }
    if (totalWeight !== 100) {
      setErrorMsg(`Component weights must total exactly 100% (currently ${totalWeight}%).`);
      return;
    }
    if (report && (report.inspection_status === 'rejected' || report.macro_detected)) {
      setErrorMsg('Remove or replace the rejected macro workbook before publishing.');
      return;
    }

    setIsSaving(true);
    try {
      let attachment: EcrTemplateAttachmentMeta | null = null;
      if (selectedFile && report && report.inspection_status === 'inspected') {
        const dataUrl =
          selectedFile.size <= MAX_INLINE_XLSX_BYTES
            ? await readFileAsDataUrl(selectedFile)
            : null;
        attachment = {
          originalFilename: report.original_filename,
          sanitizedFilename: report.sanitized_filename,
          fileSizeBytes: report.file_size_bytes,
          sha256Checksum: report.sha256_checksum,
          sheetCount: report.sheet_count,
          formulaCount: report.formula_count,
          warningCount: report.warning_count,
          detectedSheets: report.sheets.map((s) => s.sheet_name),
          hasHiddenSheet: report.sheets.some((s) => s.visibility !== 'visible'),
          fileDataUrl: dataUrl,
        };
      }

      const existingSameScope = templates.filter(
        (t) =>
          t.subjectArea.toLowerCase() === subjectArea.trim().toLowerCase() &&
          t.gradeLevel.toLowerCase() === gradeLevel.trim().toLowerCase(),
      );
      const nextVersion =
        existingSameScope.reduce((max, t) => Math.max(max, t.version), 0) + 1;

      const now = new Date().toISOString();
      const item: EcrTemplateAssignment = {
        id: crypto.randomUUID(),
        schoolSlug,
        title: title.trim() || `${subjectArea.trim()} ECR (${gradeLevel.trim()})`,
        subjectArea: subjectArea.trim(),
        gradeLevel: gradeLevel.trim(),
        calendarFormat,
        schoolYear: schoolYear.trim() || activeSchoolYear,
        memoReference: memoReference.trim(),
        passingThreshold: Math.min(100, Math.max(50, Number(passingThreshold) || 75)),
        weights: {
          writtenWork: Number(wwWeight),
          performanceTask: Number(ptWeight),
          exam: Number(examWeight),
        },
        status: 'active',
        version: nextVersion,
        attachment,
        createdBy: actorName,
        createdAt: now,
        updatedAt: now,
      };

      const saved = upsertEcrTemplate(item);
      if (!saved) {
        setErrorMsg(
          'Browser storage is full. Try uploading a smaller .xlsx workbook (under 1.5 MB) or archive older files.',
        );
        return;
      }

      const refreshed = loadSchoolEcrTemplates(schoolSlug);
      setTemplates(refreshed);
      onActiveCountChange?.(refreshed.filter((t) => t.status === 'active').length);
      setSelectedFile(null);
      setReport(null);
      setTraitHint(null);
      setTitle('');
      setSuccessMsg(
        `Published "${item.title}" v${item.version} — now live in Teacher Gradebook and reflected cleanly in Student Summaries.`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const visibleTemplates = templates.filter((t) =>
    filter === 'all' ? true : t.status === filter,
  );

  return (
    <div className="space-y-6">
      {/* Clear 3-sided workflow explanation */}
      <div className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-3 sm:p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-ink">Admin Portal</p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
              Attach updated DepEd <span className="font-mono">.xlsx</span> ECR files per subject &amp; grade level. Archive old versions anytime memos change.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Users className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-ink">Faculty Gradebook</p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
              Auto-loads active WW / PT / Exam weights for automated grading, exports PDF/Excel reports, and lets teachers download the blank ECR.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <GraduationCap className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-ink">Student Portal</p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
              Students see clean grade summaries and component weight breakdowns—never raw spreadsheets or Excel formulas.
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <p
          role="alert"
          className="rounded-md border border-blocked/25 bg-blocked-soft px-4 py-3 text-xs font-medium text-blocked"
        >
          {errorMsg}
        </p>
      )}
      {successMsg && (
        <p
          role="status"
          className="rounded-md border border-verified/25 bg-verified-soft px-4 py-3 text-xs font-medium text-verified"
        >
          {successMsg}
        </p>
      )}

      {/* Attach & Assign Form */}
      <form
        onSubmit={(e) => void handlePublish(e)}
        className="space-y-5 rounded-lg border border-line bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              Attach DepEd E-Class Record Template
            </h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Upload a macro-free <span className="font-mono">.xlsx</span> grading sheet (from DepEd Club, Teach Pinas, or TeacherPH) or start from an editable SY 2026–2027 preset.
            </p>
          </div>
        </div>

        {/* Step 1: Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed p-5 text-center transition-colors ${
            isDragging
              ? 'border-navy bg-navy-soft/40'
              : 'border-line-strong bg-surface-muted/35'
          }`}
        >
          <FileSpreadsheet className="mx-auto h-7 w-7 text-navy" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-ink">
            {isInspecting
              ? 'Inspecting workbook read-only…'
              : selectedFile
                ? selectedFile.name
                : 'Drop your DepEd E-Class Record (.xlsx) here'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {selectedFile
              ? `${formatBytes(selectedFile.size)} · Macros blocked automatically${
                  selectedFile.size > MAX_INLINE_XLSX_BYTES
                    ? ' · Inspection saved (file > 1.5 MB not cached for download)'
                    : ' · Blank .xlsx saved for teacher download'
                }`
              : 'If downloaded as .xls or .xlsm, open in Excel and Save As .xlsx first.'}
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.xlsm,.xlsb"
            onChange={handleFileInput}
            className="sr-only"
          />
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-4 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {selectedFile ? 'Replace .xlsx file' : 'Choose .xlsx Excel file'}
            </button>
            {selectedFile && (
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setReport(null);
                  setTraitHint(null);
                }}
                className="min-h-[40px] rounded-md px-3 text-xs text-ink-muted hover:text-ink"
              >
                Remove file
              </button>
            )}
          </div>

          {report && report.inspection_status === 'inspected' && (
            <div className="mt-4 rounded-md border border-verified/25 bg-verified-soft/70 px-4 py-3 text-left text-xs text-ink">
              <p className="flex items-center gap-1.5 font-semibold text-verified">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {traitHint ?? 'Workbook inspected successfully'}
              </p>
              <p className="mt-1 text-ink-secondary">
                Sheets ({report.sheet_count}):{' '}
                <span className="font-mono text-[11px] text-ink">
                  {report.sheets.map((s) => s.sheet_name).join(', ')}
                </span>
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                Formulas detected: {report.formula_count} (read-only) · SHA-256:{' '}
                {report.sha256_checksum.slice(0, 12)}…
              </p>
              {report.sheets.some((s) => s.visibility !== 'visible') && (
                <p className="mt-1 flex items-center gap-1 text-review">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Contains hidden sheet(s) (often a DepEd transmutation lookup table). Review weights below before publishing.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Step 2: Editable DepEd Presets */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-ink-muted">
            Quick-fill DepEd Subject Weights (editable starting points — updates anytime memos change):
          </p>
          <div className="flex flex-wrap gap-2">
            {ECR_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className="min-h-[34px] rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:border-navy hover:bg-navy-soft/60 hover:text-navy"
              >
                {preset.label}{' '}
                <span className="font-mono text-[10px] text-ink-muted">
                  ({preset.weights.writtenWork}/{preset.weights.performanceTask}/{preset.weights.exam})
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Step 3: Subject, Level, Calendar & Weights */}
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="ecr-title" className="block text-xs font-medium text-ink">
              Template title
            </label>
            <input
              id="ecr-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Grade 7 Math 3-Term ECR"
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="ecr-subject" className="block text-xs font-medium text-ink">
              Subject / Learning Area *
            </label>
            <input
              id="ecr-subject"
              type="text"
              required
              value={subjectArea}
              onChange={(e) => setSubjectArea(e.target.value)}
              placeholder="e.g. Mathematics, Science, MAPEH"
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="ecr-grade" className="block text-xs font-medium text-ink">
              Grade Level *
            </label>
            <select
              id="ecr-grade"
              value={gradeLevel}
              onChange={(e) => setGradeLevel(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
            >
              {GRADE_LEVEL_OPTIONS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ecr-cal" className="block text-xs font-medium text-ink">
              Calendar Format
            </label>
            <select
              id="ecr-cal"
              value={calendarFormat}
              onChange={(e) => setCalendarFormat(e.target.value as EcrCalendarFormat)}
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
            >
              <option value="three_term">3 Terms (Trimester — SY 2026–2027)</option>
              <option value="four_quarter">4 Quarters (Legacy / Custom)</option>
              <option value="two_semester">2 Semesters (Senior High School)</option>
            </select>
          </div>
          <div>
            <label htmlFor="ecr-sy" className="block text-xs font-medium text-ink">
              School Year
            </label>
            <input
              id="ecr-sy"
              type="text"
              value={schoolYear}
              onChange={(e) => setSchoolYear(e.target.value)}
              placeholder="SY 2026–2027"
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="ecr-memo" className="block text-xs font-medium text-ink">
              DepEd Order / Revision Note
            </label>
            <input
              id="ecr-memo"
              type="text"
              value={memoReference}
              onChange={(e) => setMemoReference(e.target.value)}
              placeholder="e.g. DepEd Order No. 015, s. 2026"
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
            />
          </div>
        </div>

        {/* Component weights */}
        <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-4">
          <div>
            <label htmlFor="ecr-ww" className="block text-xs font-medium text-ink">
              Written Works (%)
            </label>
            <input
              id="ecr-ww"
              type="number"
              min={0}
              max={100}
              value={wwWeight}
              onChange={(e) => setWwWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="ecr-pt" className="block text-xs font-medium text-ink">
              Performance Tasks (%)
            </label>
            <input
              id="ecr-pt"
              type="number"
              min={0}
              max={100}
              value={ptWeight}
              onChange={(e) => setPtWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="ecr-ex" className="block text-xs font-medium text-ink">
              {calendarFormat === 'four_quarter' ? 'Quarterly Exam (%)' : 'Term Exam (%)'}
            </label>
            <input
              id="ecr-ex"
              type="number"
              min={0}
              max={100}
              value={examWeight}
              onChange={(e) => setExamWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="ecr-pass" className="block text-xs font-medium text-ink">
              Passing Grade
            </label>
            <input
              id="ecr-pass"
              type="number"
              min={50}
              max={100}
              value={passingThreshold}
              onChange={(e) => setPassingThreshold(Number(e.target.value) || 75)}
              className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p
            className={`font-mono text-xs font-medium tabular-nums ${
              totalWeight === 100 ? 'text-verified' : 'text-blocked'
            }`}
          >
            Total Weight: {totalWeight}% {totalWeight === 100 ? '✓ Ready' : '(must equal 100%)'}
          </p>
          <button
            type="submit"
            disabled={isSaving || isInspecting || totalWeight !== 100}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-navy px-5 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-50"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {isSaving ? 'Publishing…' : 'Publish ECR to Faculty & Students'}
          </button>
        </div>
      </form>

      {/* Published & Archived ECR Library */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">
            Assigned ECR Templates ({templates.length})
          </h3>
          <div className="flex gap-1.5">
            {(['active', 'archived', 'all'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`min-h-[32px] rounded-md border px-3 text-xs font-medium capitalize ${
                  filter === f
                    ? 'border-navy bg-navy text-white'
                    : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {visibleTemplates.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface px-6 py-10 text-center text-sm text-ink-secondary">
            No {filter === 'all' ? '' : filter} ECR templates yet. Upload a DepEd <span className="font-mono">.xlsx</span> file or publish a preset above to activate it inside the Teacher Gradebook.
          </div>
        ) : (
          <div className="grid gap-3">
            {visibleTemplates.map((tpl) => (
              <article
                key={tpl.id}
                className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-base font-semibold text-ink">
                      {tpl.subjectArea} · {tpl.gradeLevel}
                    </h4>
                    <span className="font-mono text-[11px] font-medium text-navy">
                      v{tpl.version}
                    </span>
                    <span
                      className={`font-mono text-[11px] uppercase ${
                        tpl.status === 'active' ? 'text-verified' : 'text-ink-muted'
                      }`}
                    >
                      {tpl.status}
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {tpl.title} · {formatCalendarFormat(tpl.calendarFormat)} ·{' '}
                    <span className="font-mono">{formatWeightsSummary(tpl.weights)}</span>
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {tpl.schoolYear}
                    {tpl.memoReference ? ` · ${tpl.memoReference}` : ''}
                    {tpl.attachment ? ` · Excel: ${tpl.attachment.originalFilename}` : ' · Weights preset (no .xlsx attached)'}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {tpl.attachment?.fileDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrlFile(
                          tpl.attachment!.fileDataUrl!,
                          tpl.attachment!.originalFilename,
                        )
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      .xlsx
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const refreshed = setEcrTemplateStatus(
                        schoolSlug,
                        tpl.id,
                        tpl.status === 'active' ? 'archived' : 'active',
                      );
                      setTemplates(refreshed);
                      onActiveCountChange?.(refreshed.filter((t) => t.status === 'active').length);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink"
                  >
                    {tpl.status === 'active' ? (
                      <>
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        Archive
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Activate
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${tpl.title}`}
                    onClick={() => {
                      const refreshed = deleteEcrTemplate(schoolSlug, tpl.id);
                      setTemplates(refreshed);
                      onActiveCountChange?.(refreshed.filter((t) => t.status === 'active').length);
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line text-ink-muted hover:bg-blocked-soft hover:text-blocked"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
