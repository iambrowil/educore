import { useState, type FormEvent } from 'react';
import { Copy, Lock, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { validateConfigWeights } from '../features/grading/calculationEngine';
import { SYNTHETIC_PRESETS } from '../features/grading/syntheticPresets';
import type {
  MissingScorePolicy,
  RoundingMode,
} from '../features/grading/calculationTypes';
import type {
  AuthorityTier,
  ManagedConfigVersion,
  OfferingConfigAssignment,
  PolicyRegistryRecord,
} from '../features/policies/policyTypes';
import { DRAFT_HANDOFF_KEY } from '../features/templates/components/TemplateInterpretationPanel';

const POLICIES_STORAGE_KEY = 'educore_sandbox_policies_v1';
const CONFIGS_STORAGE_KEY = 'educore_sandbox_configs_v1';
const ASSIGNMENTS_STORAGE_KEY = 'educore_sandbox_assignments_v1';

const TIER_LABELS: Record<AuthorityTier, string> = {
  deped_issuance: 'Official DepEd Issuance',
  regional_memo: 'Regional Memorandum',
  division_memo: 'Division Memorandum',
  school_policy: 'School Policy',
  teacher_interpretation: 'Teacher Interpretation',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function buildInitialConfigs(): ManagedConfigVersion[] {
  return SYNTHETIC_PRESETS.map((preset) => ({
    id: preset.config_id,
    config_code: preset.config_id.toUpperCase().replace(/-/g, '_'),
    version_number: preset.config_version,
    status: 'published',
    policy_id: null,
    require_dual_approval: false,
    approvals: [
      {
        approver_label: 'Synthetic Preset Loader',
        decision: 'approved',
        remarks: 'Clearly labeled non-official test preset.',
        decided_at: new Date().toISOString(),
      },
    ],
    review_notes: 'Synthetic example preset for sandbox testing only.',
    published_at: new Date().toISOString(),
    definition: preset,
  }));
}

export function PoliciesApprovalsPage() {
  const { isConfigured, activeMembership, user } = useAuth();
  const isLive = isConfigured && Boolean(activeMembership);

  const [tab, setTab] = useState<'configs' | 'policies' | 'assignments'>('configs');

  const [policies, setPolicies] = useState<PolicyRegistryRecord[]>(() =>
    readStorage<PolicyRegistryRecord[]>(POLICIES_STORAGE_KEY, []),
  );
  const [configs, setConfigs] = useState<ManagedConfigVersion[]>(() =>
    readStorage<ManagedConfigVersion[]>(CONFIGS_STORAGE_KEY, buildInitialConfigs()),
  );
  const [assignments, setAssignments] = useState<OfferingConfigAssignment[]>(() =>
    readStorage<OfferingConfigAssignment[]>(ASSIGNMENTS_STORAGE_KEY, []),
  );

  // Dual approval flag mirrors schools.require_dual_approval
  const [requireDualApproval, setRequireDualApproval] = useState<boolean>(
    activeMembership?.school.require_dual_approval ?? false,
  );

  // Policy form
  const [polCode, setPolCode] = useState('');
  const [polTitle, setPolTitle] = useState('');
  const [polTier, setPolTier] = useState<AuthorityTier>('school_policy');
  const [polRef, setPolRef] = useState('');
  const [polNotes, setPolNotes] = useState('');
  const [polNotice, setPolNotice] = useState<string | null>(null);

  // Draft Config Builder form
  const [cfgTitle, setCfgTitle] = useState('');
  const [cfgCode, setCfgCode] = useState('');
  const [missingPolicy, setMissingPolicy] = useState<MissingScorePolicy>('zero');
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('half_up');
  const [passingThreshold, setPassingThreshold] = useState('75');
  const [w1Label, setW1Label] = useState('Written Work');
  const [w1Pct, setW1Pct] = useState('30');
  const [w2Label, setW2Label] = useState('Performance Task');
  const [w2Pct, setW2Pct] = useState('50');
  const [w3Label, setW3Label] = useState('Period Exam');
  const [w3Pct, setW3Pct] = useState('20');
  const [cfgError, setCfgError] = useState<string | null>(null);
  const [cfgNotice, setCfgNotice] = useState<string | null>(null);

  // Assignment form
  const [assignOfferingLabel, setAssignOfferingLabel] = useState('');
  const [assignConfigId, setAssignConfigId] = useState('');
  const [assignNotice, setAssignNotice] = useState<string | null>(null);

  const actorName = user?.email ?? 'Local Sandbox Reviewer';

  const persistConfigs = (next: ManagedConfigVersion[]) => {
    setConfigs(next);
    writeStorage(CONFIGS_STORAGE_KEY, next);
  };

  const handleLoadHandoff = () => {
    try {
      const raw = window.localStorage.getItem(DRAFT_HANDOFF_KEY);
      if (!raw) {
        setCfgError('No template interpretation handoff found yet. Run Phase 4 interpretation first.');
        return;
      }
      const handoff = JSON.parse(raw) as {
        source_filename: string;
        components: Array<{ label: string; weight_percent: number }>;
      };
      setCfgTitle(`Draft from ${handoff.source_filename}`);
      setCfgCode(`TPL_${Date.now().toString().slice(-4)}`);
      if (handoff.components[0]) {
        setW1Label(handoff.components[0].label);
        if (handoff.components[0].weight_percent) setW1Pct(String(handoff.components[0].weight_percent));
      }
      if (handoff.components[1]) {
        setW2Label(handoff.components[1].label);
        if (handoff.components[1].weight_percent) setW2Pct(String(handoff.components[1].weight_percent));
      }
      if (handoff.components[2]) {
        setW3Label(handoff.components[2].label);
        if (handoff.components[2].weight_percent) setW3Pct(String(handoff.components[2].weight_percent));
      }
      setCfgError(null);
      setCfgNotice(`Loaded header mapping draft from ${handoff.source_filename}. Verify weights sum to 100%.`);
    } catch {
      setCfgError('Could not read template handoff.');
    }
  };

  const handleAddPolicy = (event: FormEvent) => {
    event.preventDefault();
    setPolNotice(null);
    if (!polCode.trim() || !polTitle.trim()) {
      setPolNotice('Policy code and title are required.');
      return;
    }

    const record: PolicyRegistryRecord = {
      id: crypto.randomUUID(),
      school_id: activeMembership?.school_id ?? null,
      policy_code: polCode.trim().toUpperCase(),
      title: polTitle.trim(),
      authority_tier: polTier,
      reference_number: polRef.trim(),
      issuing_body: polTier === 'school_policy' ? (activeMembership?.school.name ?? 'School') : 'Official Authority',
      effective_date: new Date().toISOString().slice(0, 10),
      status: 'active',
      notes: polNotes.trim(),
    };

    const next = [record, ...policies];
    setPolicies(next);
    writeStorage(POLICIES_STORAGE_KEY, next);
    setPolCode('');
    setPolTitle('');
    setPolRef('');
    setPolNotes('');
    setPolNotice('Policy registered in registry.');
  };

  const handleCreateDraftConfig = (event: FormEvent) => {
    event.preventDefault();
    setCfgError(null);
    setCfgNotice(null);

    const def = {
      config_id: `cfg-${Date.now()}`,
      config_version: 1,
      title: cfgTitle.trim() || 'Untitled Grading Configuration',
      assessment_approach: 'numerical' as const,
      is_synthetic_preset: false,
      missing_score_policy: missingPolicy,
      rounding_mode: roundingMode,
      rounding_decimals: 0,
      passing_threshold: passingThreshold === '' ? null : Number(passingThreshold),
      components: [
        { key: 'c1', label: w1Label.trim() || 'Component 1', assessment_mode: 'numerical' as const, weight_percent: Number(w1Pct) || 0 },
        { key: 'c2', label: w2Label.trim() || 'Component 2', assessment_mode: 'numerical' as const, weight_percent: Number(w2Pct) || 0 },
        { key: 'c3', label: w3Label.trim() || 'Component 3', assessment_mode: 'numerical' as const, weight_percent: Number(w3Pct) || 0 },
      ].filter((c) => c.weight_percent > 0),
      conversion_scale: [],
    };

    const weightErrors = validateConfigWeights(def);
    if (weightErrors.length > 0) {
      setCfgError(weightErrors[0]);
      return;
    }

    const version: ManagedConfigVersion = {
      id: def.config_id,
      config_code: (cfgCode.trim() || `CFG_${configs.length + 1}`).toUpperCase(),
      version_number: 1,
      status: 'draft',
      policy_id: policies[0]?.id ?? null,
      require_dual_approval: requireDualApproval,
      approvals: [],
      review_notes: '',
      published_at: null,
      definition: def,
    };

    persistConfigs([version, ...configs]);
    setCfgTitle('');
    setCfgCode('');
    setCfgNotice('Draft configuration saved. Submit for review when ready.');
  };

  const transitionConfig = (
    id: string,
    action: 'submit' | 'approve_primary' | 'approve_secondary' | 'reject' | 'publish' | 'clone',
  ) => {
    setCfgError(null);
    setCfgNotice(null);

    const target = configs.find((c) => c.id === id);
    if (!target) return;

    if (action === 'clone') {
      const nextNum = target.version_number + 1;
      const cloned: ManagedConfigVersion = {
        ...target,
        id: `cfg-${Date.now()}`,
        version_number: nextNum,
        status: 'draft',
        approvals: [],
        published_at: null,
        review_notes: `Cloned from immutable v${target.version_number}.`,
        definition: {
          ...target.definition,
          config_id: `cfg-${Date.now()}`,
          config_version: nextNum,
          title: `${target.definition.title} (v${nextNum})`,
        },
      };
      persistConfigs([cloned, ...configs]);
      setCfgNotice(`Created editable draft v${nextNum}. Published v${target.version_number} remains locked.`);
      return;
    }

    if (target.status === 'published' || target.status === 'superseded') {
      setCfgError('Published grading configurations are immutable. Use "Clone as New Version" instead.');
      return;
    }

    if (action === 'submit') {
      persistConfigs(configs.map((c) => (c.id === id ? { ...c, status: 'in_review' } : c)));
      setCfgNotice('Configuration submitted for approval review.');
      return;
    }

    if (action === 'reject') {
      persistConfigs(
        configs.map((c) =>
          c.id === id
            ? {
                ...c,
                status: 'rejected',
                approvals: [
                  ...c.approvals,
                  { approver_label: actorName, decision: 'rejected', remarks: 'Returned for revision.', decided_at: new Date().toISOString() },
                ],
              }
            : c,
        ),
      );
      setCfgNotice('Configuration rejected and returned for editing.');
      return;
    }

    if (action === 'approve_primary' || action === 'approve_secondary') {
      const label = action === 'approve_secondary' ? 'Second Approver (Dual Review)' : actorName;
      if (target.approvals.some((a) => a.decision === 'approved' && a.approver_label === label)) {
        setCfgError('Dual approval requires two distinct approvers.');
        return;
      }
      persistConfigs(
        configs.map((c) =>
          c.id === id
            ? {
                ...c,
                status: 'approved',
                approvals: [
                  ...c.approvals,
                  { approver_label: label, decision: 'approved', remarks: 'Verified structure and weights.', decided_at: new Date().toISOString() },
                ],
              }
            : c,
        ),
      );
      setCfgNotice(`Approval recorded by ${label}.`);
      return;
    }

    if (action === 'publish') {
      const approvalCount = new Set(
        target.approvals.filter((a) => a.decision === 'approved').map((a) => a.approver_label),
      ).size;
      const needed = target.require_dual_approval ? 2 : 1;
      if (approvalCount < needed) {
        setCfgError(
          `Cannot publish yet: ${needed} distinct approval(s) required (${approvalCount} recorded).`,
        );
        return;
      }
      persistConfigs(
        configs.map((c) =>
          c.id === id
            ? { ...c, status: 'published', published_at: new Date().toISOString() }
            : c,
        ),
      );
      setCfgNotice(`Version v${target.version_number} published and permanently locked.`);
    }
  };

  const handleAssignConfig = (event: FormEvent) => {
    event.preventDefault();
    setAssignNotice(null);
    const chosen = configs.find((c) => c.id === assignConfigId);
    if (!chosen || chosen.status !== 'published') {
      setAssignNotice('Only published immutable configuration versions can be assigned.');
      return;
    }
    if (!assignOfferingLabel.trim()) {
      setAssignNotice('Enter a section/subject offering label.');
      return;
    }

    const entry: OfferingConfigAssignment = {
      id: crypto.randomUUID(),
      offering_label: assignOfferingLabel.trim(),
      config_version_id: chosen.id,
      config_title: chosen.definition.title,
      version_number: chosen.version_number,
      assigned_at: new Date().toISOString().slice(0, 10),
    };
    const next = [entry, ...assignments];
    setAssignments(next);
    writeStorage(ASSIGNMENTS_STORAGE_KEY, next);
    setAssignOfferingLabel('');
    setAssignNotice(`Assigned published v${chosen.version_number} to ${entry.offering_label}.`);
  };

  const publishedConfigs = configs.filter((c) => c.status === 'published');

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Governance & Approvals · Phase 5"
        title="Policy Registry & Configurations"
        description="Catalog official issuances versus school adaptations, review draft grading configurations, enforce optional dual approval, and lock published versions immutably before teacher gradebooks use them."
      />

      {!isLive && (
        <section className="rounded-lg border border-line bg-surface px-5 py-4 text-sm text-ink-secondary">
          <p className="font-medium text-ink">Local review sandbox active</p>
          <p className="mt-1">
            Changes stay in your browser (<span className="font-mono text-xs">localStorage</span>) until Supabase is connected with Migration <span className="font-mono text-xs">0008</span>, where PostgreSQL triggers enforce the exact same immutability and dual-approval rules server-side.
          </p>
        </section>
      )}

      {/* Segmented Tabs */}
      <div className="overflow-x-auto border-b border-line">
        <div role="tablist" className="flex min-w-max gap-1">
          {[
            { id: 'configs', label: `Configurations & Approvals (${configs.length})` },
            { id: 'policies', label: `Policy Registry (${policies.length})` },
            { id: 'assignments', label: `Class Assignments (${assignments.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id as 'configs' | 'policies' | 'assignments')}
              className={`min-h-[44px] whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                tab === item.id ? 'border-navy text-ink' : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'configs' && (
        <div className="space-y-8">
          <section className="rounded-lg border border-line bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">Draft Grading Configuration Builder</h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Weighted components must sum to exactly 100%. Drafts cannot be assigned to classes until approved and published.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadHandoff}
                className="min-h-[40px] rounded-md border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
              >
                Import Phase 4 Mapping Draft
              </button>
            </div>

            <form onSubmit={handleCreateDraftConfig} className="mt-5 space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="cfg-title" className="block text-xs font-medium text-ink">Configuration title</label>
                  <input
                    id="cfg-title"
                    type="text"
                    value={cfgTitle}
                    onChange={(e) => setCfgTitle(e.target.value)}
                    placeholder="Grade 7 Mathematics — Term 1"
                    className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-code" className="block text-xs font-medium text-ink">Config code</label>
                  <input
                    id="cfg-code"
                    type="text"
                    value={cfgCode}
                    onChange={(e) => setCfgCode(e.target.value)}
                    placeholder="MATH7_T1"
                    className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 font-mono text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-ink">Component 1 / Weight %</label>
                  <div className="mt-1 flex gap-2">
                    <input type="text" value={w1Label} onChange={(e) => setW1Label(e.target.value)} className="min-h-[44px] w-full rounded-md border border-line-strong px-2.5 text-xs" />
                    <input type="number" value={w1Pct} onChange={(e) => setW1Pct(e.target.value)} className="min-h-[44px] w-20 rounded-md border border-line-strong px-2 font-mono text-xs tabular-nums" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">Component 2 / Weight %</label>
                  <div className="mt-1 flex gap-2">
                    <input type="text" value={w2Label} onChange={(e) => setW2Label(e.target.value)} className="min-h-[44px] w-full rounded-md border border-line-strong px-2.5 text-xs" />
                    <input type="number" value={w2Pct} onChange={(e) => setW2Pct(e.target.value)} className="min-h-[44px] w-20 rounded-md border border-line-strong px-2 font-mono text-xs tabular-nums" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">Component 3 / Weight %</label>
                  <div className="mt-1 flex gap-2">
                    <input type="text" value={w3Label} onChange={(e) => setW3Label(e.target.value)} className="min-h-[44px] w-full rounded-md border border-line-strong px-2.5 text-xs" />
                    <input type="number" value={w3Pct} onChange={(e) => setW3Pct(e.target.value)} className="min-h-[44px] w-20 rounded-md border border-line-strong px-2 font-mono text-xs tabular-nums" />
                  </div>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-4">
                <div>
                  <label htmlFor="cfg-miss" className="block text-xs font-medium text-ink">Missing score rule</label>
                  <select id="cfg-miss" value={missingPolicy} onChange={(e) => setMissingPolicy(e.target.value as MissingScorePolicy)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm">
                    <option value="zero">Count as 0</option>
                    <option value="exclude">Exclude item</option>
                    <option value="incomplete">Mark Incomplete</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-round" className="block text-xs font-medium text-ink">Rounding mode</label>
                  <select id="cfg-round" value={roundingMode} onChange={(e) => setRoundingMode(e.target.value as RoundingMode)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm">
                    <option value="half_up">Half Up</option>
                    <option value="half_even">Half Even</option>
                    <option value="floor">Floor</option>
                    <option value="ceil">Ceil</option>
                    <option value="none">No rounding</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-pass" className="block text-xs font-medium text-ink">Passing threshold</label>
                  <input id="cfg-pass" type="number" value={passingThreshold} onChange={(e) => setPassingThreshold(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong px-3 font-mono text-sm tabular-nums" />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={requireDualApproval}
                      onChange={(e) => setRequireDualApproval(e.target.checked)}
                      className="h-4 w-4 rounded border-line-strong text-navy"
                    />
                    <span>Require dual approval (2)</span>
                  </label>
                </div>
              </div>

              {cfgError && <p role="alert" className="text-xs font-medium text-blocked">{cfgError}</p>}
              {cfgNotice && <p role="status" className="text-xs font-medium text-verified">{cfgNotice}</p>}

              <button type="submit" className="min-h-[44px] rounded-md bg-navy px-5 py-2 text-sm font-medium text-white hover:bg-navy-hover">
                Save as Draft
              </button>
            </form>
          </section>

          {/* Config Review & Version List */}
          <section className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold text-ink">Configuration Versions &amp; Approval Queue</h2>
            </div>
            <ul className="divide-y divide-line">
              {configs.map((cfg) => {
                const approvedCount = new Set(
                  cfg.approvals.filter((a) => a.decision === 'approved').map((a) => a.approver_label),
                ).size;
                const needed = cfg.require_dual_approval ? 2 : 1;
                const isLocked = cfg.status === 'published' || cfg.status === 'superseded';

                return (
                  <li key={cfg.id} className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{cfg.definition.title}</span>
                        <span className="font-mono text-xs text-ink-muted">v{cfg.version_number}</span>
                        {isLocked && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-verified">
                            <Lock className="h-3.5 w-3.5" /> Immutable
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-secondary tabular-nums">
                        Status: <span className="font-medium capitalize">{cfg.status.replace('_', ' ')}</span> · Approvals: {approvedCount}/{needed} ·{' '}
                        {cfg.definition.components.map((c) => `${c.label} ${c.weight_percent ? `${c.weight_percent}%` : ''}`.trim()).join(', ')}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!isLocked && (
                        <>
                          {cfg.status === 'draft' && (
                            <button type="button" onClick={() => transitionConfig(cfg.id, 'submit')} className="min-h-[40px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                              Submit Review
                            </button>
                          )}
                          <button type="button" onClick={() => transitionConfig(cfg.id, 'approve_primary')} className="min-h-[40px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                            Approve
                          </button>
                          {cfg.require_dual_approval && (
                            <button type="button" onClick={() => transitionConfig(cfg.id, 'approve_secondary')} className="min-h-[40px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                              2nd Approve
                            </button>
                          )}
                          <button type="button" onClick={() => transitionConfig(cfg.id, 'reject')} className="min-h-[40px] rounded-md border border-line-strong px-3 text-xs font-medium text-blocked hover:bg-surface-muted">
                            Reject
                          </button>
                          <button type="button" onClick={() => transitionConfig(cfg.id, 'publish')} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-navy px-3.5 text-xs font-medium text-white hover:bg-navy-hover">
                            <ShieldCheck className="h-3.5 w-3.5" /> Publish &amp; Lock
                          </button>
                        </>
                      )}
                      {isLocked && (
                        <button type="button" onClick={() => transitionConfig(cfg.id, 'clone')} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                          <Copy className="h-3.5 w-3.5" /> Clone as New Version
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      {tab === 'policies' && (
        <div className="space-y-6">
          <section className="rounded-lg border border-line bg-surface p-6">
            <h2 className="text-base font-semibold text-ink">Register Policy Issuance or Adaptation</h2>
            <form onSubmit={handleAddPolicy} className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="pol-code" className="block text-xs font-medium text-ink">Policy code</label>
                <input id="pol-code" type="text" value={polCode} onChange={(e) => setPolCode(e.target.value)} placeholder="SCH-POL-2026-01" className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong px-3 font-mono text-sm" />
              </div>
              <div>
                <label htmlFor="pol-tier" className="block text-xs font-medium text-ink">Authority tier</label>
                <select id="pol-tier" value={polTier} onChange={(e) => setPolTier(e.target.value as AuthorityTier)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm">
                  {Object.entries(TIER_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="pol-title" className="block text-xs font-medium text-ink">Title</label>
                <input id="pol-title" type="text" value={polTitle} onChange={(e) => setPolTitle(e.target.value)} placeholder="Official memorandum or school policy title" className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="pol-ref" className="block text-xs font-medium text-ink">Reference number (optional)</label>
                <input id="pol-ref" type="text" value={polRef} onChange={(e) => setPolRef(e.target.value)} placeholder="e.g., School Memo No. 04" className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="pol-notes" className="block text-xs font-medium text-ink">Notes (optional)</label>
                <input id="pol-notes" type="text" value={polNotes} onChange={(e) => setPolNotes(e.target.value)} placeholder="Scope or superseded issuance note" className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong px-3 text-sm" />
              </div>
              <div className="sm:col-span-2">
                {polNotice && <p role="status" className="mb-2 text-xs font-medium text-verified">{polNotice}</p>}
                <button type="submit" className="min-h-[44px] rounded-md bg-navy px-5 py-2 text-sm font-medium text-white hover:bg-navy-hover">
                  Add to Policy Registry
                </button>
              </div>
            </form>
          </section>

          <section className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold text-ink">Registered Policies ({policies.length})</h2>
            </div>
            {policies.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-secondary">
                No policies registered yet. EduCore never invents official DepEd issuances—add verified references here.
              </p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {policies.map((p) => (
                  <li key={p.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium text-ink">
                        {p.title} <span className="font-mono text-xs text-ink-muted">({p.policy_code})</span>
                      </span>
                      <span className="text-xs text-ink-muted">{TIER_LABELS[p.authority_tier]}</span>
                    </div>
                    {p.notes && <p className="mt-1 text-xs text-ink-secondary">{p.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === 'assignments' && (
        <div className="space-y-6">
          <section className="rounded-lg border border-line bg-surface p-6">
            <h2 className="text-base font-semibold text-ink">Assign Published Configuration to Class Offering</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Only published immutable versions appear below. Assigning a new version later never alters prior locked results.
            </p>
            <form onSubmit={handleAssignConfig} className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="asg-off" className="block text-xs font-medium text-ink">Class offering label</label>
                <input id="asg-off" type="text" value={assignOfferingLabel} onChange={(e) => setAssignOfferingLabel(e.target.value)} placeholder="T1 · Grade 7 - Rizal · Mathematics" className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="asg-cfg" className="block text-xs font-medium text-ink">Published configuration version</label>
                <select id="asg-cfg" value={assignConfigId} onChange={(e) => setAssignConfigId(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm">
                  <option value="">Select published config…</option>
                  {publishedConfigs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.definition.title} (v{c.version_number})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                {assignNotice && <p role="status" className="mb-2 text-xs font-medium text-verified">{assignNotice}</p>}
                <button type="submit" className="min-h-[44px] rounded-md bg-navy px-5 py-2 text-sm font-medium text-white hover:bg-navy-hover">
                  Assign Configuration
                </button>
              </div>
            </form>
          </section>

          <section className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold text-ink">Active Assignments ({assignments.length})</h2>
            </div>
            {assignments.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-secondary">No class offering assignments created yet.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {assignments.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
                    <span className="font-medium text-ink">{a.offering_label}</span>
                    <span className="font-mono text-xs text-ink-secondary">
                      {a.config_title} · v{a.version_number}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
