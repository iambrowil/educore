import { useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { DATABASE_DOMAINS, DB_CORE_INVARIANTS } from '../data/databaseData';
import type { DatabaseDomainId } from '../types/blueprint';

type DomainFilter = 'all' | DatabaseDomainId;

export function DatabaseStrategyPage() {
  const [filter, setFilter] = useState<DomainFilter>('all');

  const visibleDomains =
    filter === 'all'
      ? DATABASE_DOMAINS
      : DATABASE_DOMAINS.filter((domain) => domain.id === filter);

  const totalTables = DATABASE_DOMAINS.reduce(
    (sum, domain) => sum + domain.tables.length,
    0,
  );

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Deliverable 4 · Database Design Strategy · No Migrations Generated Yet"
        title="Multi-Tenant Database Strategy"
        description={`EduCore plans ${DATABASE_DOMAINS.length} core PostgreSQL domains (${totalTables} logical table groups) using UUID primary keys, school_id isolation, composite foreign keys, and immutable historical records. Actual SQL migrations begin incrementally in Phase 1.`}
      />

      {/* Core Invariants Strip */}
      <section aria-label="Database core invariants">
        <div className="grid gap-4 sm:grid-cols-2">
          {DB_CORE_INVARIANTS.map((item) => (
            <div
              key={item.title}
              className="rounded-lg border border-line bg-surface p-5"
            >
              <h2 className="text-sm font-semibold text-ink">{item.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Domain Filter */}
      <section aria-label="Filter database domains" className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Database domain filter"
            className="flex flex-wrap gap-1.5 rounded-lg border border-line bg-surface-muted/70 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              onClick={() => setFilter('all')}
              className={`min-h-[38px] whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                filter === 'all'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              All Domains
            </button>
            {DATABASE_DOMAINS.map((domain) => (
              <button
                key={domain.id}
                type="button"
                role="tab"
                aria-selected={filter === domain.id}
                onClick={() => setFilter(domain.id)}
                className={`min-h-[38px] whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  filter === domain.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {domain.shortTitle}
              </button>
            ))}
          </div>

          <p className="text-xs text-ink-muted tabular-nums">
            Showing {visibleDomains.length} of {DATABASE_DOMAINS.length} domains
          </p>
        </div>

        {/* Domain Blueprint Panels */}
        <div className="space-y-6">
          {visibleDomains.map((domain) => (
            <article
              key={domain.id}
              className="overflow-hidden rounded-lg border border-line bg-surface"
            >
              <div className="border-b border-line p-5 sm:p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold text-ink">{domain.title}</h2>
                  <span className="font-mono text-xs text-ink-muted">
                    Blueprint · Target {domain.targetPhase}
                  </span>
                </div>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
                  {domain.summary}
                </p>
                <p className="mt-3 text-xs font-medium text-navy">
                  Ownership boundary: {domain.ownershipRule}
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                      <th className="px-5 py-3">Planned Table Group</th>
                      <th className="px-5 py-3">Purpose</th>
                      <th className="px-5 py-3">Tenant Key</th>
                      <th className="px-5 py-3">History Policy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {domain.tables.map((table) => (
                      <tr key={table.name} className="hover:bg-canvas">
                        <td className="px-5 py-3 font-mono text-xs font-medium text-ink whitespace-nowrap">
                          {table.name}
                        </td>
                        <td className="px-5 py-3 text-ink-secondary">{table.purpose}</td>
                        <td className="px-5 py-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                          {table.isolationKey}
                        </td>
                        <td className="px-5 py-3 text-xs text-ink-secondary whitespace-nowrap">
                          {table.historyPolicy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-line bg-canvas/60 px-5 py-4 sm:px-6">
                <p className="text-xs font-semibold text-ink">Key Design Constraints</p>
                <ul className="mt-1.5 grid gap-1.5 text-xs text-ink-secondary sm:grid-cols-2 lg:grid-cols-3">
                  {domain.keyConstraints.map((constraint) => (
                    <li key={constraint} className="flex gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-navy" aria-hidden="true" />
                      <span>{constraint}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
