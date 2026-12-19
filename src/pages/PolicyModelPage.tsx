import { useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import {
  ASSESSMENT_APPROACHES,
  POLICY_AUTHORITY_TIERS,
} from '../data/policyData';

type PolicyTab = 'authority' | 'approaches';

export function PolicyModelPage() {
  const [activeTab, setActiveTab] = useState<PolicyTab>('authority');

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="DepEd Alignment & Assessment Architecture · No Invented Formulas"
        title="Policy Authority & Grading Model"
        description="EduCore keeps official Philippine basic education policy strictly separate from uploaded spreadsheets, AI suggestions, and active grading rules—while supporting four compatible assessment approaches."
      />

      {/* Interactive Tab Switcher */}
      <div
        role="tablist"
        aria-label="Policy and assessment views"
        className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-surface-muted/70 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'authority'}
          onClick={() => setActiveTab('authority')}
          className={`min-h-[40px] whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-colors duration-150 ${
            activeTab === 'authority'
              ? 'bg-surface text-ink shadow-xs'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Five Policy Authority Tiers
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'approaches'}
          onClick={() => setActiveTab('approaches')}
          className={`min-h-[40px] whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-colors duration-150 ${
            activeTab === 'approaches'
              ? 'bg-surface text-ink shadow-xs'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Four Assessment Approaches
        </button>
      </div>

      {activeTab === 'authority' ? (
        <section aria-label="Five policy authority tiers" className="space-y-6">
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Tier</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Role in EduCore</th>
                  <th className="px-5 py-3">Can Activate Gradebook?</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {POLICY_AUTHORITY_TIERS.map((tier) => (
                  <tr key={tier.rank} className="align-top hover:bg-canvas">
                    <td className="px-5 py-4 font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                      0{tier.rank}
                    </td>
                    <td className="px-5 py-4 min-w-[200px]">
                      <p className="font-semibold text-ink">{tier.title}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">{tier.authorityLevel}</p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="text-ink-secondary">{tier.description}</p>
                      <p className="mt-1.5 text-xs text-ink-muted">
                        In practice: {tier.exampleInPractice}
                      </p>
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap text-xs font-medium">
                      {tier.canPublishDirectly ? (
                        <span className="text-verified">Yes · After approval</span>
                      ) : (
                        <span className="text-ink-muted">No · Input only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-line bg-surface p-5 sm:p-6">
            <h2 className="text-base font-semibold text-ink">
              Policy Verification Principle
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
              EduCore does not assume older grading directives remain active forever, and it never fabricates DepEd formulas or compliance claims. When specific grading rules are configured in Phase 5, administrators link verified official issuances (number, publication date, effective date, applicable grade levels, and source document) and clearly label any private-school or institutional adaptations.
            </p>
          </div>
        </section>
      ) : (
        <section aria-label="Four compatible assessment approaches" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {ASSESSMENT_APPROACHES.map((approach) => (
              <article
                key={approach.id}
                className="flex flex-col rounded-lg border border-line bg-surface p-6"
              >
                <p className="text-xs font-medium text-ink-muted">{approach.tagline}</p>
                <h2 className="mt-1.5 text-lg font-semibold text-ink">{approach.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                  {approach.description}
                </p>

                <ul className="mt-4 space-y-1.5 text-sm text-ink-secondary">
                  {approach.keyElements.map((element) => (
                    <li key={element} className="flex gap-2">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-navy" aria-hidden="true" />
                      <span>{element}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-auto pt-5 text-xs leading-relaxed">
                  <div className="border-t border-line pt-4">
                    <p className="font-medium text-ink">Compatibility</p>
                    <p className="mt-0.5 text-ink-secondary">{approach.compatibilityNote}</p>
                    <p className="mt-2 text-ink-muted">{approach.k12Example}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="rounded-lg border border-line bg-navy-soft/70 p-5 sm:p-6">
            <h2 className="text-base font-semibold text-navy">
              Combined Activity Example
            </h2>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-secondary">
              A single classroom performance task can simultaneously evaluate a <span className="font-medium text-ink">learning competency</span>, apply a <span className="font-medium text-ink">multi-criterion rubric</span>, attach <span className="font-medium text-ink">descriptive teacher feedback</span>, and feed an approved <span className="font-medium text-ink">numerical score component</span>. EduCore’s data model never forces every assessment into one formula.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
