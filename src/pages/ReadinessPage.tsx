import { useState } from 'react';
import { CheckSquare, Square } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';

const UAT_STORAGE_KEY = 'educore_phase9_uat_checklist_v1';

interface UatItem {
  id: string;
  area: string;
  label: string;
  verification: string;
}

const UAT_ITEMS: UatItem[] = [
  {
    id: 'db-migrations',
    area: 'Database & RLS',
    label: 'Apply Migrations 0001–0010 in strict order on Supabase',
    verification: 'Verify all tables and private storage bucket educore-templates exist.',
  },
  {
    id: 'rls-tests',
    area: 'Database & RLS',
    label: 'Run self-rolling-back isolation tests 0001–0004',
    verification: 'Confirm PASS notices for cross-school isolation, LRN masking, dual approval & immutable audit logs.',
  },
  {
    id: 'env-secrets',
    area: 'Security',
    label: 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY only in client env',
    verification: 'Confirm SUPABASE_SERVICE_ROLE_KEY is never prefixed with VITE_ or committed to Git.',
  },
  {
    id: 'privacy-ra10173',
    area: 'RA 10173 Privacy',
    label: 'Use synthetic student records only until official rollout approval',
    verification: 'Confirm LRN visibility is restricted to students.read_lrn / students.manage_lrn roles.',
  },
  {
    id: 'legacy-grading-retirement',
    area: 'Legacy Workflow Retirement',
    label: 'Confirm retired grade-entry, Excel-template inspection, and browser-supplied export routes remain disabled',
    verification: 'Verify legacy score-entry and spreadsheet export endpoints return 410, template-inspection endpoints return 404, and no active Template Lab navigation remains.',
  },
  {
    id: 'ecr-records',
    area: 'Academic Records',
    label: 'Test ECR filing, manual entry of teacher-issued grades, and independent verification',
    verification: 'Confirm source ECRs are retained, entered grades match the teacher-issued record, and submitter and verifier are different people.',
  },
  {
    id: 'tablet-uat',
    area: 'Tablet UAT',
    label: 'Test roster intake, ECR filing, academic structure & reports at tablet width (~768px–1024px)',
    verification: 'Verify touch targets >=44px, horizontal table scrolling, and printable report layout.',
  },
  {
    id: 'backups-deploy',
    area: 'Deployment',
    label: 'Enable automated Supabase backups and deploy Node/Express server on Render',
    verification: 'Verify /api/health responds 200 and production build runs via npm run build && npm start.',
  },
];

export function ReadinessPage() {
  const [checkedIds, setCheckedIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(UAT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const toggle = (id: string) => {
    const next = checkedIds.includes(id)
      ? checkedIds.filter((item) => item !== id)
      : [...checkedIds, id];
    setCheckedIds(next);
    try {
      window.localStorage.setItem(UAT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Production Readiness · Phase 9"
        title="Security, QA & Deployment Readiness"
        description="Pre-rollout verification checklist covering database migrations, RLS isolation, privacy hygiene, ECR filing, independent grade verification, tablet usability, and deployment."
      />

      <dl className="grid grid-cols-2 gap-6 border-b border-line pb-6 sm:grid-cols-4">
        <div>
          <dt className="text-xs font-medium text-ink-muted">SQL Migrations</dt>
          <dd className="mt-1 font-display text-2xl font-semibold text-ink tabular-nums">0001–0010</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-ink-muted">RLS Test Suites</dt>
          <dd className="mt-1 font-display text-2xl font-semibold text-ink tabular-nums">4 Scripts</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-ink-muted">Pilot Workflow</dt>
          <dd className="mt-1 font-mono text-sm font-semibold text-ink">ECR + verification</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-ink-muted">UAT Progress</dt>
          <dd className="mt-1 font-display text-2xl font-semibold text-ink tabular-nums">
            {checkedIds.length} / {UAT_ITEMS.length}
          </dd>
        </div>
      </dl>

      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">Pre-Rollout UAT Checklist</h2>
        </div>
        <ul className="divide-y divide-line">
          {UAT_ITEMS.map((item) => {
            const done = checkedIds.includes(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => toggle(item.id)}
                  className="flex min-h-[56px] w-full items-start gap-3.5 px-5 py-4 text-left transition-colors hover:bg-surface-muted/50"
                >
                  {done ? (
                    <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-verified" />
                  ) : (
                    <Square className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className={`text-sm font-medium ${done ? 'line-through text-ink-muted' : 'text-ink'}`}>
                        {item.label}
                      </span>
                      <span className="text-xs text-ink-muted">· {item.area}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-secondary">{item.verification}</p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-lg border border-line bg-surface p-6 text-sm leading-relaxed text-ink-secondary">
        <h2 className="text-base font-semibold text-ink">Deployment Commands (Render + Supabase)</h2>
        <div className="mt-3 space-y-1.5 font-mono text-xs text-ink">
          <p>npm install</p>
          <p>npx vitest run</p>
          <p>npm run lint</p>
          <p>npm run build</p>
          <p>npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=server.js</p>
          <p>NODE_ENV=production node server.js</p>
        </div>
      </section>
    </div>
  );
}
