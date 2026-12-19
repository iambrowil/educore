import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, RotateCcw } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import {
  ACCOUNT_REQUIREMENTS,
  ENV_REQUIREMENTS,
  PHASE_0_CHECKLIST,
  ROADMAP_PHASES,
} from '../data/roadmapData';

type PhaseFilter = 'all' | 'active' | 'planned';

const CHECKLIST_STORAGE_KEY = 'educore_phase0_checklist';

export function RoadmapPage() {
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('all');
  const [checkedIds, setCheckedIds] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (!saved) return [];
      const parsed: unknown = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string')
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedIds));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, [checkedIds]);

  const toggleItem = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const resetChecklist = () => {
    setCheckedIds([]);
  };

  const visiblePhases =
    phaseFilter === 'all'
      ? ROADMAP_PHASES
      : ROADMAP_PHASES.filter((phase) => phase.status === phaseFilter);

  const completedCount = checkedIds.length;
  const totalCount = PHASE_0_CHECKLIST.length;

  return (
    <div className="space-y-10">
      <PageHeader
        kicker="Deliverable 5 · Development Plan & Readiness Tracker"
        title="Development Roadmap"
        description="EduCore grows phase by phase—testing and reviewing each milestone before advancing. Use the interactive Phase 0 checklist below (saved only in your browser) to confirm readiness for Phase 1."
      />

      {/* Interactive Phase 0 Review Checklist */}
      <section aria-labelledby="checklist-heading" className="rounded-lg border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 id="checklist-heading" className="text-lg font-semibold text-ink">
              Phase 0 Review Checklist
            </h2>
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              {completedCount} of {totalCount} items reviewed · Saved locally in this browser only
            </p>
          </div>
          {completedCount > 0 && (
            <button
              type="button"
              onClick={resetChecklist}
              className="inline-flex min-h-[40px] items-center gap-1.5 self-start whitespace-nowrap rounded-md border border-line px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink sm:self-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset checklist
            </button>
          )}
        </div>

        <ul className="divide-y divide-line">
          {PHASE_0_CHECKLIST.map((item) => {
            const isChecked = checkedIds.includes(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  aria-pressed={isChecked}
                  className="flex min-h-[60px] w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-canvas sm:px-6"
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                      isChecked
                        ? 'border-navy bg-navy text-white'
                        : 'border-line-strong bg-surface text-transparent'
                    }`}
                    aria-hidden="true"
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm font-medium ${
                        isChecked ? 'text-ink-muted line-through' : 'text-ink'
                      }`}
                    >
                      {item.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-muted">
                      {item.category} · {item.howToVerify}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Phase 0–9 Roadmap List */}
      <section aria-labelledby="phases-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="phases-heading" className="text-lg font-semibold text-ink">
            Complete Phase Sequence (0–9)
          </h2>

          <div
            role="tablist"
            aria-label="Filter roadmap phases"
            className="inline-flex gap-1 self-start rounded-lg border border-line bg-surface-muted/70 p-1 sm:self-auto"
          >
            {(['all', 'active', 'planned'] as PhaseFilter[]).map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={phaseFilter === option}
                onClick={() => setPhaseFilter(option)}
                className={`min-h-[36px] whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                  phaseFilter === option
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {option === 'all' ? 'All Phases' : option}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-line rounded-lg border border-line bg-surface">
          {visiblePhases.map((phase) => (
            <article key={phase.id} className="p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="font-mono text-xs font-medium text-ink-muted tabular-nums">
                    Phase {phase.phaseNumber}
                  </span>
                  <h3 className="text-base font-semibold text-ink">{phase.title}</h3>
                </div>
                <span
                  className={`text-xs font-medium ${
                    phase.status === 'active' ? 'text-navy' : 'text-ink-muted'
                  }`}
                >
                  {phase.status === 'active' ? 'Active · Ready for review' : 'Planned'}
                </span>
              </div>

              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
                {phase.goal}
              </p>

              <div className="mt-4 grid gap-4 md:grid-cols-[1.2fr_0.8fr]">
                <div>
                  <p className="text-xs font-semibold text-ink">Key Deliverables</p>
                  <ul className="mt-1.5 space-y-1 text-xs text-ink-secondary">
                    {phase.deliverables.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-navy" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-ink">Exit Criteria</p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                      {phase.exitCriteria}
                    </p>
                  </div>
                  {phase.moduleRoute && (
                    <Link
                      to={phase.moduleRoute}
                      className="inline-flex min-h-[36px] items-center gap-1 self-start text-xs font-medium text-navy hover:text-navy-hover"
                    >
                      Inspect module spec
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Required Environment Variables */}
      <section aria-labelledby="env-heading">
        <h2 id="env-heading" className="mb-1 text-lg font-semibold text-ink">
          Planned Environment Variables
        </h2>
        <p className="mb-4 text-sm text-ink-secondary">
          Documented as placeholders inside <span className="font-mono text-xs text-ink">.env.example</span>. None are active or required to run Phase 0.
        </p>

        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                <th className="px-5 py-3">Variable Name</th>
                <th className="px-5 py-3">Scope</th>
                <th className="px-5 py-3">Needed In</th>
                <th className="px-5 py-3">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ENV_REQUIREMENTS.map((env) => (
                <tr key={env.name}>
                  <td className="px-5 py-3 font-mono text-xs font-medium text-ink whitespace-nowrap">
                    {env.name}
                  </td>
                  <td className="px-5 py-3 text-xs whitespace-nowrap">
                    <span className={env.scope === 'Server Only' ? 'font-medium text-blocked' : 'text-ink-secondary'}>
                      {env.scope}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                    {env.requiredInPhase}
                  </td>
                  <td className="px-5 py-3 text-ink-secondary">{env.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Required Accounts */}
      <section aria-labelledby="accounts-heading">
        <h2 id="accounts-heading" className="mb-4 text-lg font-semibold text-ink">
          External Accounts Roadmap
        </h2>
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                <th className="px-5 py-3">Service</th>
                <th className="px-5 py-3">Role in EduCore</th>
                <th className="px-5 py-3">When Needed</th>
                <th className="px-5 py-3">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ACCOUNT_REQUIREMENTS.map((acc) => (
                <tr key={acc.service}>
                  <td className="px-5 py-3.5 font-medium text-ink whitespace-nowrap">
                    {acc.service}
                  </td>
                  <td className="px-5 py-3.5 text-ink-secondary">{acc.roleInSystem}</td>
                  <td className="px-5 py-3.5 font-mono text-xs text-ink-muted whitespace-nowrap">
                    {acc.whenNeeded}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-ink-secondary">{acc.costTierNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
