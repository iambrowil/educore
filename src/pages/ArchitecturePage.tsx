import { useState } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import {
  ARCHITECTURE_LAYERS,
  MAIN_DATA_FLOW,
  TRUST_ZONES,
} from '../data/architectureData';
import type { TrustZoneId } from '../types/blueprint';

const ZONE_STYLE: Record<TrustZoneId, string> = {
  untrusted: 'border-line bg-surface-muted/70 text-ink',
  server: 'border-navy/25 bg-navy-soft/80 text-navy',
  data: 'border-line-strong bg-surface text-ink',
  'external-ai': 'border-review/30 bg-review-soft/70 text-review',
};

export function ArchitecturePage() {
  const [selectedLayerId, setSelectedLayerId] = useState<string>(ARCHITECTURE_LAYERS[0].id);
  const activeLayer =
    ARCHITECTURE_LAYERS.find((layer) => layer.id === selectedLayerId) ??
    ARCHITECTURE_LAYERS[0];

  const zoneLayers = (zone: TrustZoneId) =>
    ARCHITECTURE_LAYERS.filter((layer) => layer.zone === zone);

  return (
    <div className="space-y-10">
      <PageHeader
        kicker="Deliverables 1 & 2 · System Architecture & Trust Boundaries"
        title="System Architecture"
        description="Explore how EduCore separates user devices, trusted school workflows, PDF processing, multi-tenant records storage, and optional AI assistance. Tap any layer below to inspect its responsibilities and security rules."
      />

      {/* Interactive Diagram + Side Inspector */}
      <section aria-label="Interactive architecture diagram" className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          {/* Zone 1: Untrusted Client */}
          <div className="rounded-lg border border-line bg-surface p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">1. Untrusted Zone · Browser &amp; Tablet</h2>
              <span className="text-xs text-ink-muted">No secrets allowed</span>
            </div>
            <div className="grid gap-2.5">
              {zoneLayers('untrusted').map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={`flex min-h-[56px] w-full flex-col items-start justify-center rounded-md border px-4 py-3 text-left transition-colors duration-150 ${
                    selectedLayerId === layer.id
                      ? 'border-navy bg-navy text-white'
                      : 'border-line bg-canvas text-ink hover:border-line-strong'
                  }`}
                >
                  <span className="text-sm font-semibold">{layer.label}</span>
                  <span
                    className={`mt-0.5 text-xs ${
                      selectedLayerId === layer.id ? 'text-white/80' : 'text-ink-muted'
                    }`}
                  >
                    {layer.shortTitle} · {layer.phase}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-ink-muted">
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
            <span>Trust Boundary 1 · HTTPS · Bearer JWT · Zod input validation</span>
          </div>

          {/* Zone 2: Trusted Server */}
          <div className="rounded-lg border border-line bg-surface p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">2. Trusted Server Zone · Node.js &amp; Express</h2>
              <span className="text-xs text-ink-muted">Modular monolith</span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {zoneLayers('server').map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={`flex min-h-[72px] w-full flex-col items-start justify-between rounded-md border px-3.5 py-3 text-left transition-colors duration-150 ${
                    selectedLayerId === layer.id
                      ? 'border-navy bg-navy text-white'
                      : 'border-line bg-canvas text-ink hover:border-line-strong'
                  }`}
                >
                  <span className="text-sm font-semibold leading-snug">{layer.shortTitle}</span>
                  <span
                    className={`mt-2 text-xs ${
                      selectedLayerId === layer.id ? 'text-white/80' : 'text-ink-muted'
                    }`}
                  >
                    {layer.phase}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-ink-muted">
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
            <span>Trust Boundary 2 · Scoped queries · Row Level Security · Private buckets</span>
          </div>

          {/* Zone 3 & 4 */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-surface p-4 sm:p-5">
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-ink">3. Data &amp; Storage Zone</h2>
                <p className="text-xs text-ink-muted">School-isolated vault</p>
              </div>
              {zoneLayers('data').map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={`flex min-h-[68px] w-full flex-col items-start justify-center rounded-md border px-4 py-3 text-left transition-colors duration-150 ${
                    selectedLayerId === layer.id
                      ? 'border-navy bg-navy text-white'
                      : 'border-line bg-canvas text-ink hover:border-line-strong'
                  }`}
                >
                  <span className="text-sm font-semibold">{layer.label}</span>
                  <span
                    className={`mt-0.5 text-xs ${
                      selectedLayerId === layer.id ? 'text-white/80' : 'text-ink-muted'
                    }`}
                  >
                    {layer.shortTitle} · {layer.phase}
                  </span>
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-line bg-surface p-4 sm:p-5">
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-ink">4. Restricted External Boundary</h2>
                <p className="text-xs text-ink-muted">Explicit school opt-in only</p>
              </div>
              {zoneLayers('external-ai').map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={`flex min-h-[68px] w-full flex-col items-start justify-center rounded-md border px-4 py-3 text-left transition-colors duration-150 ${
                    selectedLayerId === layer.id
                      ? 'border-navy bg-navy text-white'
                      : 'border-line bg-canvas text-ink hover:border-line-strong'
                  }`}
                >
                  <span className="text-sm font-semibold">{layer.shortTitle}</span>
                  <span
                    className={`mt-0.5 text-xs ${
                      selectedLayerId === layer.id ? 'text-white/80' : 'text-ink-muted'
                    }`}
                  >
                    Opt-in only · {layer.phase}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Layer Inspector Panel */}
        <aside
          aria-live="polite"
          className="flex flex-col rounded-lg border border-line bg-surface p-5 sm:p-6"
        >
          <div className="border-b border-line pb-4">
            <p className="text-xs font-medium text-ink-muted">
              <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium ${ZONE_STYLE[activeLayer.zone]}`}>
                {activeLayer.zoneLabel}
              </span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>{activeLayer.phase}</span>
            </p>
            <h2 className="mt-3 text-xl font-semibold text-ink">{activeLayer.label}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              {activeLayer.summary}
            </p>
          </div>

          <div className="space-y-5 pt-5 text-sm">
            <div>
              <h3 className="text-xs font-semibold text-ink">Plain-English Analogy</h3>
              <p className="mt-1.5 leading-relaxed text-ink-secondary">
                {activeLayer.beginnerAnalogy}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-ink">Responsibilities</h3>
              <ul className="mt-2 space-y-1.5 text-ink-secondary">
                {activeLayer.responsibilities.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-navy" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-ink">Security Guardrails</h3>
              <ul className="mt-2 space-y-1.5 text-ink-secondary">
                {activeLayer.securityRules.map((rule) => (
                  <li key={rule} className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-blocked" aria-hidden="true" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-line pt-4">
              <p className="text-xs font-semibold text-ink">Key Technologies</p>
              <p className="mt-1 font-mono text-xs text-ink-secondary">
                {activeLayer.technologies.join(' · ')}
              </p>
            </div>
          </div>
        </aside>
      </section>

      {/* Main End-to-End Data Flow */}
      <section aria-labelledby="dataflow-heading">
        <div className="mb-4">
          <h2 id="dataflow-heading" className="text-lg font-semibold text-ink">
            Primary School Records Data Flow
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            How roster intake and completed teacher ECR PDFs become verified, consolidated school records and downloadable archives—without grade computation.
          </p>
        </div>

        <div className="divide-y divide-line rounded-lg border border-line bg-surface">
          {MAIN_DATA_FLOW.map((step) => (
            <div key={step.id} className="grid gap-3 p-5 md:grid-cols-[240px_1fr] md:gap-6">
              <div>
                <p className="font-mono text-xs text-ink-muted tabular-nums">
                  Step 0{step.id}
                </p>
                <h3 className="mt-1 text-sm font-semibold text-ink">{step.title}</h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                  <span>{step.from}</span>
                  <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{step.to}</span>
                </p>
              </div>
              <div className="space-y-1.5">
                <p className="text-sm leading-relaxed text-ink-secondary">{step.description}</p>
                <p className="text-xs font-medium text-navy">Guardrail: {step.guardrail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Trust Zone Summary Table */}
      <section aria-labelledby="zones-heading">
        <h2 id="zones-heading" className="mb-4 text-lg font-semibold text-ink">
          Trust Zone Summary
        </h2>
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                <th className="px-5 py-3">Trust Zone</th>
                <th className="px-5 py-3">What Lives Here</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {TRUST_ZONES.map((zone) => (
                <tr key={zone.id}>
                  <td className="px-5 py-3.5 font-medium text-ink whitespace-nowrap">
                    {zone.title}
                  </td>
                  <td className="px-5 py-3.5 text-ink-secondary">{zone.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
