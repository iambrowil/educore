import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { PLANNED_MODULES } from '../data/modulesData';
import { NotFoundPage } from './NotFoundPage';

export function ModuleFoundationPage() {
  const { moduleId } = useParams<{ moduleId: string }>();
  const spec = moduleId ? PLANNED_MODULES[moduleId] : undefined;

  if (!spec) {
    return <NotFoundPage />;
  }

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={`Planned Module · Target ${spec.targetPhase} · ${spec.statusLabel}`}
        title={spec.title}
        description={spec.summary}
        action={
          <Link
            to="/roadmap"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            View in Roadmap
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      {/* Honest Empty-State Notice */}
      <section
        aria-label="Phase 0 implementation boundary"
        className="rounded-lg border border-line bg-surface p-6"
      >
        <h2 className="text-base font-semibold text-ink">
          Module Intentionally Empty in Phase 0
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
          No fake student records, simulated uploads, or placeholder buttons are rendered here. This screen reserves the route, navigation placement, and engineering specification so the real implementation can slot cleanly into{' '}
          <span className="font-medium text-ink">{spec.targetPhase}</span> once Phase 0 and its prerequisites are approved.
        </p>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-ink-muted">
          <span>Prerequisites: {spec.prerequisites.join(' · ')}</span>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-sm font-semibold text-ink">Planned Capabilities</h2>
          <ul className="mt-3 space-y-2 text-sm text-ink-secondary">
            {spec.coreCapabilities.map((item) => (
              <li key={item} className="flex gap-2.5">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-navy" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-sm font-semibold text-ink">Non-Negotiable Rules</h2>
          <ul className="mt-3 space-y-2 text-sm text-ink-secondary">
            {spec.nonNegotiableRules.map((rule) => (
              <li key={rule} className="flex gap-2.5">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-blocked" aria-hidden="true" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="rounded-lg border border-line bg-surface p-6">
        <h2 className="text-sm font-semibold text-ink">Planned Authorized Roles</h2>
        <p className="mt-1 text-xs text-ink-muted">
          To be enforced on the backend API and PostgreSQL Row Level Security—never by hiding UI buttons alone.
        </p>
        <p className="mt-3 text-sm text-ink-secondary">
          {spec.plannedRoles.join(' · ')}
        </p>
      </section>

      <div>
        <Link
          to="/"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-navy hover:text-navy-hover"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Phase 0 Overview
        </Link>
      </div>
    </div>
  );
}
