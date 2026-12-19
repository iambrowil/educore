import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { ENGINE_VERSION } from '../features/grading/calculationEngine';
import { SYNTHETIC_PRESETS } from '../features/grading/syntheticPresets';
import type { ManagedConfigVersion, PolicyRegistryRecord } from '../features/policies/policyTypes';
import { fetchAcademicSnapshot } from '../features/academic/academicService';
import { SNAPSHOTS_STORAGE_KEY, type StoredGradeSnapshot } from './GradebookPage';

interface HudMetrics {
  publishedConfigs: number;
  draftConfigs: number;
  totalPolicies: number;
  totalSnapshots: number;
  finalizedSnapshots: number;
  draftSnapshots: number;
  recentSnapshots: StoredGradeSnapshot[];
  liveYears: number | null;
  liveSections: number | null;
  liveStudents: number | null;
}

function readLocalArray<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

export function OverviewPage() {
  const { isConfigured, activeMembership, profile, user, hasPermission } = useAuth();
  const isLive = isConfigured && Boolean(activeMembership);

  const [metrics, setMetrics] = useState<HudMetrics>(() => {
    const configs = readLocalArray<ManagedConfigVersion>('educore_sandbox_configs_v1');
    const policies = readLocalArray<PolicyRegistryRecord>('educore_sandbox_policies_v1');
    const snapshots = readLocalArray<StoredGradeSnapshot>(SNAPSHOTS_STORAGE_KEY);

    const publishedConfigs =
      configs.length > 0
        ? configs.filter((c) => c.status === 'published').length
        : SYNTHETIC_PRESETS.length;
    const draftConfigs = configs.filter(
      (c) => c.status === 'draft' || c.status === 'in_review',
    ).length;

    const sortedSnapshots = [...snapshots].sort((a, b) =>
      b.saved_at.localeCompare(a.saved_at),
    );

    return {
      publishedConfigs,
      draftConfigs,
      totalPolicies: policies.length,
      totalSnapshots: snapshots.length,
      finalizedSnapshots: snapshots.filter(
        (s) => s.result_status === 'finalized' || s.result_status === 'revised',
      ).length,
      draftSnapshots: snapshots.filter((s) => s.result_status === 'draft').length,
      recentSnapshots: sortedSnapshots.slice(0, 5),
      liveYears: null,
      liveSections: null,
      liveStudents: null,
    };
  });

  useEffect(() => {
    if (!isLive || !activeMembership) return;
    let active = true;
    void fetchAcademicSnapshot(
      activeMembership.school_id,
      hasPermission('students.read_lrn'),
    ).then((res) => {
      if (!active || !res.ok || !res.data) return;
      setMetrics((prev) => ({
        ...prev,
        liveYears: res.data!.schoolYears.length,
        liveSections: res.data!.sections.length,
        liveStudents: res.data!.students.length,
      }));
    });
    return () => {
      active = false;
    };
  }, [isLive, activeMembership, hasPermission]);

  const greetingName = profile?.display_name || user?.email?.split('@')[0] || null;

  const quickActions = [
    {
      title: 'Academic Structure',
      description: 'School years, flexible periods, grade levels, curricula, sections, and learner enrollments.',
      status:
        metrics.liveSections !== null
          ? `${metrics.liveSections} sections · ${metrics.liveStudents ?? 0} students`
          : isConfigured
            ? 'Sign in to load records'
            : 'Sandbox ready',
      to: '/academic',
      icon: Layers,
    },
    {
      title: 'Excel Template Lab',
      description: 'Inspect blank .xlsx workbooks read-only, map headers deterministically, and block macros.',
      status: 'Read-only parser live',
      to: '/templates',
      icon: FileSpreadsheet,
    },
    {
      title: 'Policies & Approvals',
      description: 'Register official issuances, approve draft grading configs, and lock published versions.',
      status: `${metrics.publishedConfigs} published · ${metrics.draftConfigs} pending`,
      to: '/policies',
      icon: Scale,
    },
    {
      title: 'Dynamic Gradebook',
      description: 'Record numerical, rubric, competency, or descriptive entries with finalization locking.',
      status: `${metrics.draftSnapshots} draft · ${metrics.finalizedSnapshots} finalized`,
      to: '/gradebook',
      icon: BookOpenCheck,
    },
    {
      title: 'Records & Reports',
      description: 'Verify snapshot reproducibility, print clean reports, and export CSV/JSON safely.',
      status: `${metrics.totalSnapshots} snapshots`,
      to: '/records',
      icon: FolderKanban,
    },
    {
      title: 'Launch Readiness',
      description: 'Pre-rollout security, RA 10173 privacy, migration, and tablet UAT checklist.',
      status: 'Checklist available',
      to: '/readiness',
      icon: ShieldCheck,
    },
  ];

  const primaryNextStep =
    metrics.draftConfigs > 0
      ? {
          title: 'Review pending grading configurations',
          detail: `${metrics.draftConfigs} draft or in-review configuration(s) are waiting in the approval queue.`,
          to: '/policies',
          cta: 'Open Approvals',
        }
      : metrics.totalSnapshots === 0
        ? {
            title: 'Run your first gradebook calculation',
            detail: 'Select a published configuration inside Dynamic Gradebook to score sample learners and generate a locked snapshot.',
            to: '/gradebook',
            cta: 'Open Gradebook',
          }
        : {
            title: 'Verify locked report reproducibility',
            detail: `${metrics.totalSnapshots} snapshot(s) are saved. Re-run fingerprint verification or export printable reports.`,
            to: '/records',
            cta: 'Open Reports',
          };

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={
          isLive && activeMembership
            ? activeMembership.school.name
            : 'EduCore · School Operations HUD'
        }
        title={greetingName ? `Welcome back, ${greetingName}` : 'School Command Dashboard'}
        description={
          isLive
            ? 'Live school-scoped overview of academic structure, approved grading configurations, teacher gradebooks, and reproducible reports.'
            : 'Quick-launch hub for academic calendars, read-only template inspection, grading approvals, dynamic gradebooks, and reproducible reports.'
        }
        action={
          <Link
            to="/gradebook"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md bg-navy px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-navy-hover"
          >
            Open Gradebook
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      {/* Heads-Up Live Metric Strip (100% real state, zero invented KPIs) */}
      <section aria-label="Live workspace summary">
        <div className="grid grid-cols-2 divide-y divide-line rounded-lg border border-line bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">
              {metrics.liveYears !== null ? 'School Years' : 'Published Configs'}
            </p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums">
              {metrics.liveYears !== null ? metrics.liveYears : metrics.publishedConfigs}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              {metrics.liveYears !== null ? 'Active tenant calendar' : 'Immutable & ready'}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">
              {metrics.liveStudents !== null ? 'Students' : 'Saved Snapshots'}
            </p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums">
              {metrics.liveStudents !== null ? metrics.liveStudents : metrics.totalSnapshots}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              {metrics.liveStudents !== null ? 'RLS-scoped roster' : `${metrics.draftSnapshots} draft preview`}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">Finalized Records</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums">
              {metrics.finalizedSnapshots}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Locked snapshots</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">Registered Policies</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums">
              {metrics.totalPolicies}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Verified references</p>
          </div>
        </div>
      </section>

      {/* Quick-Launch Command Tiles */}
      <section aria-labelledby="workspaces-heading">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="workspaces-heading" className="text-base font-semibold text-ink">
            Quick Access Workspaces
          </h2>
          <span className="text-xs text-ink-muted">Tap any tile to launch</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {quickActions.map((tile) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.to}
                to={tile.to}
                className="group flex min-h-[140px] flex-col justify-between rounded-lg border border-line bg-surface p-5 transition-colors duration-150 hover:border-navy/50 hover:bg-surface"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-navy-soft text-navy">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-navy"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-4">
                  <h3 className="text-[15px] font-semibold text-ink group-hover:text-navy">
                    {tile.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    {tile.description}
                  </p>
                  <p className="mt-2.5 font-mono text-[11px] text-ink-muted tabular-nums">
                    {tile.status}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Lower HUD Split: Recent Snapshots + Recommended Next Action */}
      <div className="grid gap-6 lg:grid-cols-[1.45fr_0.55fr]">
        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">Recent Gradebook Snapshots</h2>
            <Link
              to="/records"
              className="text-xs font-medium text-navy hover:text-navy-hover"
            >
              View all
            </Link>
          </div>

          {metrics.recentSnapshots.length === 0 ? (
            <div className="px-5 py-8 text-sm text-ink-secondary">
              <p className="font-medium text-ink">No snapshots saved yet</p>
              <p className="mt-1">
                Records appear here as soon as you save a draft or finalize grades in the{' '}
                <Link to="/gradebook" className="font-medium text-navy hover:underline">
                  Dynamic Gradebook
                </Link>
                .
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {metrics.recentSnapshots.map((snap) => (
                <li
                  key={snap.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">
                      {snap.student_label}{' '}
                      <span className="font-mono text-xs font-normal text-ink-muted">
                        ({snap.student_number})
                      </span>
                    </p>
                    <p className="truncate text-xs text-ink-secondary">
                      {snap.offering_label} · v{snap.config_version}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-right">
                    <span
                      className={`text-xs font-medium capitalize ${
                        snap.result_status === 'draft' ? 'text-review' : 'text-verified'
                      }`}
                    >
                      {snap.result_status}
                    </span>
                    <span className="w-10 font-display text-base font-semibold text-ink tabular-nums">
                      {snap.result.final_numeric_grade ?? '—'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col justify-between gap-6 rounded-lg border border-line bg-surface p-5">
          <div>
            <p className="text-xs font-medium text-ink-muted">Recommended Next Action</p>
            <h2 className="mt-2 text-base font-semibold text-ink">
              {primaryNextStep.title}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              {primaryNextStep.detail}
            </p>
            <Link
              to={primaryNextStep.to}
              className="mt-4 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-navy-hover"
            >
              <span>{primaryNextStep.cta}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="border-t border-line pt-4 text-xs leading-relaxed text-ink-secondary">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">Data Connection</span>
              <span className="font-medium text-ink">
                {isLive ? 'Live Supabase' : isConfigured ? 'Sign-in Required' : 'Local Sandbox'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-ink-muted">Calculation Engine</span>
              <span className="font-mono text-[11px] text-ink">{ENGINE_VERSION}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
