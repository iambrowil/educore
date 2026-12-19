import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, FileSpreadsheet, History, Lock, Save, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { useSchool } from '../features/school/SchoolContext';
import {
  downloadDataUrlFile,
  loadSchoolEcrTemplates,
} from '../features/school/ecrTemplateStorage';
import {
  ecrTemplateToGradingConfig,
  formatCalendarFormat,
  formatWeightsSummary,
} from '../features/school/ecrTemplateTypes';
import {
  ENGINE_VERSION,
  calculateLearnerResult,
} from '../features/grading/calculationEngine';
import {
  SYNTHETIC_ITEMS_BY_CONFIG,
  SYNTHETIC_PRESETS,
} from '../features/grading/syntheticPresets';
import type {
  AssessmentItemInput,
  CompetencyRating,
  ComputedLearnerResult,
  GradingConfigDefinition,
  LearnerScoreInput,
  ScoreStatus,
} from '../features/grading/calculationTypes';
import type { ManagedConfigVersion } from '../features/policies/policyTypes';

export const SNAPSHOTS_STORAGE_KEY = 'educore_sandbox_snapshots_v1';
const AUDIT_STORAGE_KEY = 'educore_sandbox_grade_audit_v1';
const CONFIGS_STORAGE_KEY = 'educore_sandbox_configs_v1';

interface SyntheticLearner {
  student_id: string;
  student_number: string;
  label: string;
}

const SANDBOX_LEARNERS: SyntheticLearner[] = [
  { student_id: 'syn-stu-1', student_number: 'SYN-2026-0001', label: 'Synthetic Learner A' },
  { student_id: 'syn-stu-2', student_number: 'SYN-2026-0002', label: 'Synthetic Learner B' },
  { student_id: 'syn-stu-3', student_number: 'SYN-2026-0003', label: 'Synthetic Learner C' },
];

export interface StoredGradeSnapshot {
  id: string;
  offering_label: string;
  student_number: string;
  student_label: string;
  config_title: string;
  config_version: number;
  is_synthetic: boolean;
  result_status: 'draft' | 'finalized' | 'revised';
  saved_at: string;
  result: ComputedLearnerResult;
}

interface RevisionAuditEntry {
  id: string;
  student_number: string;
  reason: string;
  previous_fingerprint: string;
  new_fingerprint: string;
  actor: string;
  created_at: string;
}

function loadPublishedConfigs(): GradingConfigDefinition[] {
  try {
    const raw = window.localStorage.getItem(CONFIGS_STORAGE_KEY);
    if (raw) {
      const managed = JSON.parse(raw) as ManagedConfigVersion[];
      const published = managed
        .filter((c) => c.status === 'published')
        .map((c) => c.definition);
      if (published.length > 0) return published;
    }
  } catch {
    // Fallback to synthetic presets
  }
  return SYNTHETIC_PRESETS;
}

function buildItemsForConfig(config: GradingConfigDefinition): AssessmentItemInput[] {
  const presetItems = SYNTHETIC_ITEMS_BY_CONFIG[config.config_id];
  if (presetItems) return presetItems;

  if (config.config_id.startsWith('ecr-')) {
    const ww = config.components.find((c) => c.key === 'ww');
    const pt = config.components.find((c) => c.key === 'pt');
    const qa = config.components.find((c) => c.key === 'qa');
    const out: AssessmentItemInput[] = [];
    if (ww) {
      out.push(
        { item_id: 'ww-1', component_key: 'ww', title: 'WW 1 (Quiz)', assessment_mode: 'numerical', max_score: 20 },
        { item_id: 'ww-2', component_key: 'ww', title: 'WW 2 (Quiz)', assessment_mode: 'numerical', max_score: 30 },
      );
    }
    if (pt) {
      out.push(
        { item_id: 'pt-1', component_key: 'pt', title: 'PT 1 (Output)', assessment_mode: 'numerical', max_score: 50 },
        { item_id: 'pt-2', component_key: 'pt', title: 'PT 2 (Project)', assessment_mode: 'numerical', max_score: 50 },
      );
    }
    if (qa) {
      out.push(
        { item_id: 'qa-1', component_key: 'qa', title: qa.label.includes('Quarter') ? 'Quarterly Exam' : 'Term Exam', assessment_mode: 'numerical', max_score: 50 },
      );
    }
    if (out.length > 0) return out;
  }

  return config.components.map((comp, idx) => ({
    item_id: `${comp.key}-item-${idx + 1}`,
    component_key: comp.key,
    title: `${comp.label} Score`,
    assessment_mode: comp.assessment_mode,
    max_score: comp.max_score ?? 50,
  }));
}

export function GradebookPage() {
  const { user } = useAuth();
  const { currentUser, settings, isAdmin } = useSchool();
  const [searchParams] = useSearchParams();
  const schoolEcrTemplates = useMemo(
    () => loadSchoolEcrTemplates(settings.schoolSlug).filter((t) => t.status === 'active'),
    [settings.schoolSlug],
  );
  const availableConfigs = useMemo(() => {
    const ecrConfigs = schoolEcrTemplates.map(ecrTemplateToGradingConfig);
    return [...ecrConfigs, ...loadPublishedConfigs()];
  }, [schoolEcrTemplates]);

  const subjectOptions = useMemo(
    () =>
      (currentUser?.subjectsHandled ?? []).map(
        (sub) => `${sub.subjectName} · ${sub.gradeLevel} — ${sub.sectionName}`,
      ),
    [currentUser?.subjectsHandled],
  );

  const initialSubject =
    searchParams.get('subject') ||
    subjectOptions[0] ||
    `${settings.activePeriod} · Sample Class`;

  const [selectedConfigId, setSelectedConfigId] = useState<string>(
    availableConfigs[0]?.config_id ?? '',
  );
  const [offeringLabel, setOfferingLabel] = useState(initialSubject);
  const [scoresByStudent, setScoresByStudent] = useState<
    Record<string, Record<string, LearnerScoreInput>>
  >({});
  const [isFinalized, setIsFinalized] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [revisionReason, setRevisionReason] = useState('');
  const [revisionTargetId, setRevisionTargetId] = useState<string>('');
  const [auditLog, setAuditLog] = useState<RevisionAuditEntry[]>(() => {
    try {
      const raw = window.localStorage.getItem(AUDIT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as RevisionAuditEntry[]) : [];
    } catch {
      return [];
    }
  });

  const activeConfig =
    availableConfigs.find((c) => c.config_id === selectedConfigId) ?? availableConfigs[0];
  const activeEcrTemplate = useMemo(
    () =>
      activeConfig?.config_id.startsWith('ecr-')
        ? schoolEcrTemplates.find((t) => `ecr-${t.id}` === activeConfig.config_id) ?? null
        : null,
    [activeConfig, schoolEcrTemplates],
  );
  const items = useMemo(
    () => (activeConfig ? buildItemsForConfig(activeConfig) : []),
    [activeConfig],
  );

  const getScore = (studentId: string, itemId: string): LearnerScoreInput => {
    return (
      scoresByStudent[studentId]?.[itemId] ?? {
        item_id: itemId,
        status: 'missing',
      }
    );
  };

  const setScore = (studentId: string, itemId: string, patch: Partial<LearnerScoreInput>) => {
    if (isFinalized && revisionTargetId !== studentId) {
      setStatusNotice('Gradebook is finalized and locked. Open an authorized revision request below to amend a specific learner.');
      return;
    }

    setScoresByStudent((prev) => {
      const studentMap = prev[studentId] ?? {};
      const current = studentMap[itemId] ?? { item_id: itemId, status: 'missing' as ScoreStatus };
      return {
        ...prev,
        [studentId]: {
          ...studentMap,
          [itemId]: { ...current, ...patch, item_id: itemId },
        },
      };
    });
    setStatusNotice(null);
  };

  const computedRows = useMemo(() => {
    if (!activeConfig) return [];
    return SANDBOX_LEARNERS.map((learner) => {
      const scoreList = items.map((item) => getScore(learner.student_id, item.item_id));
      const result = calculateLearnerResult(activeConfig, items, scoreList);
      return { learner, result };
    });
  }, [activeConfig, items, scoresByStudent]);

  const persistSnapshots = (mode: 'draft' | 'finalized' | 'revised') => {
    if (!activeConfig) return;
    const now = new Date().toISOString();
    const newEntries: StoredGradeSnapshot[] = computedRows.map(({ learner, result }) => ({
      id: `${activeConfig.config_id}:${activeConfig.config_version}:${learner.student_id}:${mode}`,
      offering_label: offeringLabel.trim() || 'Sample Class',
      student_number: learner.student_number,
      student_label: learner.label,
      config_title: activeConfig.title,
      config_version: activeConfig.config_version,
      is_synthetic: true,
      result_status: mode,
      saved_at: now,
      result,
    }));

    try {
      const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
      const existing = raw ? (JSON.parse(raw) as StoredGradeSnapshot[]) : [];
      const filtered = existing.filter(
        (e) => !newEntries.some((n) => n.id === e.id),
      );
      window.localStorage.setItem(
        SNAPSHOTS_STORAGE_KEY,
        JSON.stringify([...newEntries, ...filtered]),
      );
    } catch {
      // Ignore storage errors
    }
  };

  const handleSaveDraft = () => {
    if (computedRows.some((r) => r.result.status === 'invalid')) {
      setStatusNotice('Fix validation errors highlighted in the table before saving draft.');
      return;
    }
    persistSnapshots('draft');
    setStatusNotice(`Draft saved at ${new Date().toLocaleTimeString()} using engine ${ENGINE_VERSION}.`);
  };

  const handleFinalize = () => {
    if (computedRows.some((r) => r.result.status === 'invalid')) {
      setStatusNotice('Cannot finalize while validation errors remain.');
      return;
    }
    persistSnapshots('finalized');
    setIsFinalized(true);
    setRevisionTargetId('');
    setStatusNotice(
      'Gradebook finalized and locked. Snapshots pinned to the active configuration version and sent to Records & Reports.',
    );
  };

  const handleCommitRevision = () => {
    if (!revisionTargetId || revisionReason.trim().length < 5) {
      setStatusNotice('Enter a revision reason of at least 5 characters before recording the amendment.');
      return;
    }

    const row = computedRows.find((r) => r.learner.student_id === revisionTargetId);
    if (!row) return;

    const entry: RevisionAuditEntry = {
      id: crypto.randomUUID(),
      student_number: row.learner.student_number,
      reason: revisionReason.trim(),
      previous_fingerprint: 'locked-prior-snapshot',
      new_fingerprint: row.result.snapshot_fingerprint,
      actor: user?.email ?? 'Local Sandbox Reviewer',
      created_at: new Date().toISOString(),
    };
    const nextAudit = [entry, ...auditLog];
    setAuditLog(nextAudit);
    try {
      window.localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(nextAudit));
    } catch {
      // Ignore storage errors
    }

    persistSnapshots('revised');
    setRevisionTargetId('');
    setRevisionReason('');
    setStatusNotice(`Audited revision recorded for ${row.learner.student_number}.`);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={`${settings.activeSchoolYear} · ${settings.activePeriod}`}
        title="Gradebook"
        description="Select a subject, enter learner scores, and save a draft or finalize grades ready for PDF and Excel export."
      />

      {/* Subject & Setup Selector */}
      <section className="grid gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-2">
        <div>
          <label htmlFor="gb-cfg" className="block text-xs font-medium text-ink">
            Grading setup
          </label>
          <select
            id="gb-cfg"
            value={selectedConfigId}
            onChange={(e) => {
              setSelectedConfigId(e.target.value);
              setIsFinalized(false);
              setRevisionTargetId('');
              setStatusNotice(null);
            }}
            className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
          >
            {availableConfigs.map((cfg) => (
              <option key={`${cfg.config_id}-${cfg.config_version}`} value={cfg.config_id}>
                {cfg.title} (v{cfg.config_version})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="gb-off" className="block text-xs font-medium text-ink">
            Subject &amp; section
          </label>
          {subjectOptions.length > 0 ? (
            <div className="mt-1 space-y-2">
              <select
                id="gb-off-select"
                aria-label="Switch assigned subject"
                value={subjectOptions.includes(offeringLabel) ? offeringLabel : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    setOfferingLabel(e.target.value);
                    setIsFinalized(false);
                  }
                }}
                className="min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
              >
                {subjectOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
                <option value="__custom__">Custom label…</option>
              </select>
              {!subjectOptions.includes(offeringLabel) && (
                <input
                  id="gb-off"
                  type="text"
                  value={offeringLabel}
                  onChange={(e) => setOfferingLabel(e.target.value)}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                />
              )}
            </div>
          ) : (
            <input
              id="gb-off"
              type="text"
              value={offeringLabel}
              onChange={(e) => setOfferingLabel(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
            />
          )}
        </div>
      </section>

      {/* Active School ECR Banner */}
      {activeEcrTemplate ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-navy/25 bg-navy-soft/50 px-5 py-3.5 text-xs">
          <div className="space-y-0.5">
            <p className="flex items-center gap-1.5 font-semibold text-navy">
              <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
              Active School ECR · {activeEcrTemplate.subjectArea} ({activeEcrTemplate.gradeLevel}) v
              {activeEcrTemplate.version}
            </p>
            <p className="text-ink-secondary">
              {formatCalendarFormat(activeEcrTemplate.calendarFormat)} ·{' '}
              <span className="font-mono">{formatWeightsSummary(activeEcrTemplate.weights)}</span>
              {activeEcrTemplate.memoReference ? ` · ${activeEcrTemplate.memoReference}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeEcrTemplate.attachment?.fileDataUrl && (
              <button
                type="button"
                onClick={() =>
                  downloadDataUrlFile(
                    activeEcrTemplate.attachment!.fileDataUrl!,
                    activeEcrTemplate.attachment!.originalFilename,
                  )
                }
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-navy/35 bg-surface px-3 font-medium text-navy hover:bg-navy hover:text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download Blank ECR (.xlsx)
              </button>
            )}
            <Link
              to="/records"
              className="inline-flex min-h-[36px] items-center rounded-md border border-line-strong bg-surface px-3 font-medium text-ink hover:bg-surface-muted"
            >
              Export PDF / Excel Reports
            </Link>
          </div>
        </section>
      ) : (
        isAdmin && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-line-strong bg-surface-muted/35 px-5 py-3 text-xs text-ink-secondary">
            <span>
              No official DepEd ECR template attached yet. Attach your school&apos;s{' '}
              <span className="font-mono">.xlsx</span> grading sheets per subject &amp; grade level to automate weights here.
            </span>
            <Link
              to="/admin?tab=ecr"
              className="inline-flex min-h-[34px] items-center rounded-md bg-navy px-3 font-medium text-white hover:bg-navy-hover"
            >
              Attach ECR Template
            </Link>
          </section>
        )
      )}

      {/* Dynamic Grid */}
      {activeConfig && (
        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                {activeConfig.title}
                {isFinalized && (
                  <span className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-verified">
                    <Lock className="h-3.5 w-3.5" /> Finalized &amp; Locked
                  </span>
                )}
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Missing policy: <span className="font-mono">{activeConfig.missing_score_policy}</span> · Rounding: <span className="font-mono">{activeConfig.rounding_mode}</span> · Engine: <span className="font-mono">{ENGINE_VERSION}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={isFinalized}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
              >
                <Save className="h-4 w-4" /> Save Draft
              </button>
              <button
                type="button"
                onClick={handleFinalize}
                disabled={isFinalized}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy-hover disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" /> Finalize &amp; Lock
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-4 py-3">Learner (Synthetic)</th>
                  {items.map((item) => (
                    <th key={item.item_id} className="px-3 py-3">
                      <div className="text-ink">{item.title}</div>
                      {item.assessment_mode === 'numerical' && (
                        <div className="font-mono text-[11px] font-normal text-ink-muted tabular-nums">
                          max {item.max_score}
                        </div>
                      )}
                    </th>
                  ))}
                  <th className="px-4 py-3">Computed Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {computedRows.map(({ learner, result }) => {
                  const rowLocked = isFinalized && revisionTargetId !== learner.student_id;
                  return (
                    <tr key={learner.student_id}>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-ink">{learner.label}</div>
                        <div className="font-mono text-xs text-ink-muted tabular-nums">
                          {learner.student_number}
                        </div>
                      </td>

                      {items.map((item) => {
                        const sc = getScore(learner.student_id, item.item_id);
                        const comp = activeConfig.components.find(
                          (c) => c.key === item.component_key,
                        );

                        return (
                          <td key={item.item_id} className="space-y-1.5 px-3 py-3 align-top">
                            {item.assessment_mode === 'numerical' && (
                              <input
                                type="number"
                                min={0}
                                max={item.max_score}
                                disabled={rowLocked || sc.status === 'excused' || sc.status === 'exempt'}
                                value={sc.numeric_score ?? ''}
                                placeholder="—"
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setScore(learner.student_id, item.item_id, {
                                    status: raw === '' ? 'missing' : 'recorded',
                                    numeric_score: raw === '' ? null : Number(raw),
                                  });
                                }}
                                className="min-h-[40px] w-24 rounded-md border border-line-strong bg-surface px-2.5 font-mono text-xs text-ink tabular-nums disabled:bg-surface-muted"
                              />
                            )}

                            {item.assessment_mode === 'rubric' && (
                              <select
                                disabled={rowLocked}
                                value={sc.rubric_level_key ?? ''}
                                onChange={(e) =>
                                  setScore(learner.student_id, item.item_id, {
                                    status: e.target.value ? 'recorded' : 'missing',
                                    rubric_level_key: e.target.value || null,
                                  })
                                }
                                className="min-h-[40px] w-36 rounded-md border border-line-strong bg-surface px-2 text-xs text-ink disabled:bg-surface-muted"
                              >
                                <option value="">Missing</option>
                                {(comp?.rubric_levels ?? []).map((lvl) => (
                                  <option key={lvl.level_key} value={lvl.level_key}>
                                    {lvl.label} ({lvl.points}pt)
                                  </option>
                                ))}
                              </select>
                            )}

                            {item.assessment_mode === 'competency' && (
                              <select
                                disabled={rowLocked}
                                value={sc.competency_rating ?? ''}
                                onChange={(e) =>
                                  setScore(learner.student_id, item.item_id, {
                                    status: e.target.value ? 'recorded' : 'missing',
                                    competency_rating: (e.target.value || null) as CompetencyRating | null,
                                  })
                                }
                                className="min-h-[40px] w-36 rounded-md border border-line-strong bg-surface px-2 text-xs text-ink disabled:bg-surface-muted"
                              >
                                <option value="">Not Observed</option>
                                <option value="beginning">Beginning</option>
                                <option value="developing">Developing</option>
                                <option value="proficient">Proficient</option>
                                <option value="advanced">Advanced</option>
                              </select>
                            )}

                            {item.assessment_mode === 'descriptive' && (
                              <input
                                type="text"
                                disabled={rowLocked}
                                value={sc.descriptive_value ?? ''}
                                placeholder="Observation…"
                                onChange={(e) =>
                                  setScore(learner.student_id, item.item_id, {
                                    status: e.target.value.trim() ? 'recorded' : 'missing',
                                    descriptive_value: e.target.value,
                                  })
                                }
                                className="min-h-[40px] w-44 rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink disabled:bg-surface-muted"
                              />
                            )}

                            <select
                              aria-label={`Status for ${learner.label} ${item.title}`}
                              disabled={rowLocked}
                              value={sc.status}
                              onChange={(e) =>
                                setScore(learner.student_id, item.item_id, {
                                  status: e.target.value as ScoreStatus,
                                })
                              }
                              className="block rounded border border-line bg-surface-muted/50 px-1.5 py-0.5 text-[11px] text-ink-muted disabled:opacity-60"
                            >
                              <option value="recorded">Recorded</option>
                              <option value="missing">Missing</option>
                              <option value="excused">Excused</option>
                              <option value="exempt">Exempt</option>
                            </select>
                          </td>
                        );
                      })}

                      <td className="px-4 py-3 align-top">
                        {result.status === 'invalid' ? (
                          <div className="text-xs font-medium text-blocked">
                            {result.validation_errors[0]}
                          </div>
                        ) : result.status === 'incomplete' ? (
                          <div className="text-xs font-medium text-review">Incomplete</div>
                        ) : (
                          <div className="space-y-0.5">
                            {result.final_numeric_grade !== null && (
                              <div className="font-display text-lg font-semibold text-ink tabular-nums">
                                {result.final_numeric_grade}
                                {result.raw_weighted_score !== null && (
                                  <span className="ml-1.5 font-mono text-xs font-normal text-ink-muted">
                                    (raw {result.raw_weighted_score.toFixed(1)})
                                  </span>
                                )}
                              </div>
                            )}
                            {result.final_descriptor && (
                              <div className="text-xs text-ink-secondary">
                                {result.final_descriptor}
                              </div>
                            )}
                            <div className="font-mono text-[10px] text-ink-muted">
                              #{result.snapshot_fingerprint.slice(0, 8)}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {statusNotice && (
            <p role="status" className="border-t border-line px-5 py-3 text-xs font-medium text-verified">
              {statusNotice}
            </p>
          )}
        </section>
      )}

      {/* Audited Revision Panel when Finalized */}
      {isFinalized && (
        <section className="rounded-lg border border-line bg-surface p-6">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-navy" />
            <h2 className="text-base font-semibold text-ink">Authorized Revision Workflow</h2>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Select a learner to unlock their row temporarily, amend the score, and log an immutable before/after audit entry.
          </p>
          <div className="mt-4 grid gap-3.5 sm:grid-cols-3">
            <select
              value={revisionTargetId}
              onChange={(e) => setRevisionTargetId(e.target.value)}
              className="min-h-[44px] rounded-md border border-line-strong bg-surface px-3 text-sm"
            >
              <option value="">Select learner to revise…</option>
              {SANDBOX_LEARNERS.map((l) => (
                <option key={l.student_id} value={l.student_id}>
                  {l.label} ({l.student_number})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={revisionReason}
              onChange={(e) => setRevisionReason(e.target.value)}
              placeholder="Documented correction reason"
              className="min-h-[44px] rounded-md border border-line-strong px-3 text-sm"
            />
            <button
              type="button"
              onClick={handleCommitRevision}
              className="min-h-[44px] rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-hover"
            >
              Commit Audited Revision
            </button>
          </div>
        </section>
      )}

      {auditLog.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="border-b border-line px-5 py-3.5">
            <h3 className="text-sm font-semibold text-ink">Revision Audit Log ({auditLog.length})</h3>
          </div>
          <ul className="divide-y divide-line text-xs">
            {auditLog.map((entry) => (
              <li key={entry.id} className="px-5 py-3">
                <span className="font-mono font-medium text-ink">{entry.student_number}</span>{' '}
                — {entry.reason}{' '}
                <span className="text-ink-muted">
                  ({entry.actor} · #{entry.new_fingerprint.slice(0, 8)})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
