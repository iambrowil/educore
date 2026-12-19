import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { NAVIGATION_GROUPS } from '../data/navigation';

const DESIGN_PRINCIPLES = [
  {
    index: '01',
    title: 'Configurable rather than hardcoded',
    detail:
      'Academic periods, curricula, grade conversion tables, and assessment weights live in approved database configurations—not fixed code assumptions.',
  },
  {
    index: '02',
    title: 'Data-driven rather than spreadsheet-dependent',
    detail:
      'Uploaded Excel templates act strictly as structural references for human review. Teachers work inside clean digital gradebooks generated from approved rules.',
  },
  {
    index: '03',
    title: 'Secure by default',
    detail:
      'Every tenant-owned record carries school_id isolation. Backend checks and PostgreSQL Row Level Security enforce permissions—never hidden UI buttons alone.',
  },
  {
    index: '04',
    title: 'Auditable and historically reproducible',
    detail:
      'Published grading configurations are immutable. Past academic results remain linked to the exact rule version used when finalized.',
  },
  {
    index: '05',
    title: 'Modular and maintainable',
    detail:
      'A modular monolith keeps domains clearly separated (identity, academics, templates, grading, records) while staying approachable for beginner maintenance.',
  },
  {
    index: '06',
    title: 'Accessible for school personnel',
    detail:
      'Tablet-first touch targets, plain everyday language, high-contrast surfaces, and calm layouts reduce cognitive load for teachers and staff.',
  },
];

const BLUEPRINT_CARDS = [
  {
    index: '01',
    title: 'System Architecture & Trust Boundaries',
    meta: '6 layers · 4 trust zones · 4-step data flow',
    description:
      'Inspect how the React client, Express API, read-only Excel lab, deterministic calculation engine, Supabase platform, and optional AI boundary communicate.',
    to: '/architecture',
    cta: 'Open Architecture',
  },
  {
    index: '02',
    title: 'Multi-Tenant Database Strategy',
    meta: '6 domains · Composite school_id keys · No SQL yet',
    description:
      'Review how tenant isolation, configurable academic calendars, versioned grading rules, and multi-year learner histories are modeled before Phase 1 migrations.',
    to: '/database',
    cta: 'Inspect Strategy',
  },
  {
    index: '03',
    title: 'Policy Authority & Assessment Model',
    meta: '5 authority tiers · 4 compatible approaches',
    description:
      'See how official DepEd issuances stay distinct from uploaded Excel files and AI drafts, and how numerical, descriptive, rubric, and competency models coexist.',
    to: '/policy-model',
    cta: 'View Model',
  },
  {
    index: '04',
    title: 'Phased Roadmap & Readiness Checklist',
    meta: 'Phases 0–9 · Interactive local checklist',
    description:
      'Track Phase 0 inspection items on your tablet and review future environment variables and accounts before moving into Phase 1.',
    to: '/roadmap',
    cta: 'Open Roadmap',
  },
];

export function OverviewPage() {
  const plannedModules = NAVIGATION_GROUPS.find((g) => g.id === 'modules')?.items ?? [];

  return (
    <div className="space-y-10">
      <PageHeader
        kicker="Phase 0 · Architecture & Project Foundation · Philippine K–12 Basic Education"
        title="EduCore Foundation Workspace"
        description="A disciplined, tablet-first starting shell for EduCore. Review the architecture, database isolation strategy, policy framework, and roadmap below before we connect authentication or a database in Phase 1."
        action={
          <Link
            to="/architecture"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md bg-navy px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-navy-hover"
          >
            Inspect Architecture
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      {/* Quick orientation summary row (flat hairline strip, no nested boxes) */}
      <section aria-label="Phase 0 scope summary">
        <div className="grid grid-cols-2 divide-y divide-line rounded-lg border border-line bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">Current Phase</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums">
              Phase 0
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Foundation &amp; blueprint</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">Target Rollout</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink">
              K–12
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Single school, multi-tenant ready</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">Live Database</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink">
              Deferred
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Scheduled for Phase 1</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">Student Records</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums">
              0
            </p>
            <p className="mt-1 text-xs text-ink-secondary">No fake records created</p>
          </div>
        </div>
      </section>

      {/* Transparent Environment Alignment Note */}
      <section
        aria-label="Database environment note"
        className="rounded-lg border border-line bg-navy-soft/70 p-5 sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold text-navy">
              Environment Alignment Note · Supabase Target
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              EduCore’s architecture targets <span className="font-medium text-ink">Supabase PostgreSQL, Auth, Storage, and Row Level Security</span>.
              Because Google AI Studio runs a managed Node/Vite preview rather than provisioning Supabase projects natively,
              Phase 0 keeps the frontend shell completely local with zero database lock-in. At the start of Phase 1, you can either connect your own external Supabase project or choose AI Studio’s hosted PostgreSQL option.
            </p>
          </div>
          <Link
            to="/roadmap"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-navy transition-colors hover:text-navy-hover"
          >
            See Phase 1 prep
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Interactive Phase 0 Deliverables */}
      <section aria-labelledby="deliverables-heading">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="deliverables-heading" className="text-lg font-semibold text-ink">
            Architecture Blueprint Sections
          </h2>
          <span className="text-xs text-ink-muted">4 interactive views</span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {BLUEPRINT_CARDS.map((card) => (
            <Link
              key={card.to}
              to={card.to}
              className="group flex flex-col justify-between rounded-lg border border-line bg-surface p-6 transition-colors duration-150 hover:border-line-strong"
            >
              <div>
                <p className="text-xs text-ink-muted">
                  <span className="font-mono tabular-nums">{card.index}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{card.meta}</span>
                </p>
                <h3 className="mt-2 text-lg font-semibold text-ink group-hover:text-navy">
                  {card.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                  {card.description}
                </p>
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-navy">
                {card.cta}
                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Core Engineering Philosophy */}
      <section aria-labelledby="principles-heading">
        <div className="mb-4">
          <h2 id="principles-heading" className="text-lg font-semibold text-ink">
            Core Design Philosophy
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Six non-negotiable standards carried through every upcoming phase of EduCore.
          </p>
        </div>

        <div className="divide-y divide-line rounded-lg border border-line bg-surface">
          {DESIGN_PRINCIPLES.map((item) => (
            <div
              key={item.index}
              className="grid gap-2 p-5 sm:grid-cols-[260px_1fr] sm:items-baseline sm:gap-6"
            >
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {item.index}.
                </span>
                <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
              </div>
              <p className="text-sm leading-relaxed text-ink-secondary">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Planned Modules Preview Index */}
      <section aria-labelledby="modules-heading">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="modules-heading" className="text-lg font-semibold text-ink">
            Planned System Modules
          </h2>
          <span className="text-xs text-ink-muted">Foundation specs only</span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                <th className="px-5 py-3">Module</th>
                <th className="px-5 py-3">Target Phase</th>
                <th className="px-5 py-3">Current State</th>
                <th className="px-5 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {plannedModules.map((mod) => (
                <tr key={mod.to} className="transition-colors hover:bg-canvas">
                  <td className="px-5 py-3.5 font-medium text-ink">{mod.label}</td>
                  <td className="px-5 py-3.5 font-mono text-xs text-ink-secondary tabular-nums">
                    {mod.phaseTag}
                  </td>
                  <td className="px-5 py-3.5 text-ink-secondary">
                    Specification ready · Not yet implemented
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <Link
                      to={mod.to}
                      className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap text-xs font-medium text-navy hover:text-navy-hover"
                    >
                      View spec
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
