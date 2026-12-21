import { useMemo, useState, type ChangeEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  HardDrive,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  ECR_TEMPLATES_STORAGE_KEY,
  loadAllEcrTemplates,
} from '../../features/school/ecrTemplateStorage';
import {
  SITE_DESIGN_STORAGE_KEY,
  useSchool,
} from '../../features/school/SchoolContext';
import {
  SITE_ACCENT_OPTIONS,
  isAdminOrCoordinatorRole,
  type SiteAccentKey,
} from '../../features/school/schoolTypes';
import { SNAPSHOTS_STORAGE_KEY } from '../../pages/GradebookPage';

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;

interface TabFeedbackProps {
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

function AccentSwatchPicker({
  value,
  onChange,
  label,
}: {
  value: SiteAccentKey;
  onChange: (accent: SiteAccentKey) => void;
  label: string;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-ink">{label}</p>
      <div className="flex flex-wrap gap-2">
        {SITE_ACCENT_OPTIONS.map((opt) => {
          const active = value === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => onChange(opt.key)}
              className={`inline-flex min-h-[34px] items-center gap-2 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-navy bg-navy-soft text-ink'
                  : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
              }`}
            >
              <span
                className={`h-3.5 w-3.5 rounded-full border border-black/15 ${opt.swatchClass}`}
                aria-hidden="true"
              />
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Global site landing page UI/UX editor + per-tenant page design override manager.
 */
export function SiteHeroTab({ onFeedback, onError }: TabFeedbackProps) {
  const {
    schools,
    activeSchool,
    siteDesign,
    updateSiteDesign,
    resetSiteDesign,
    updateSchoolPageDesign,
  } = useSchool();

  const [scope, setScope] = useState<'global' | string>('global');

  const selectedSchool =
    scope === 'global' ? null : schools.find((s) => s.schoolSlug === scope) ?? null;

  const readImageFile = (
    event: ChangeEvent<HTMLInputElement>,
    onLoaded: (dataUrl: string) => void,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      onError('Upload a PNG, JPEG, or WebP hero image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onError('Hero image must be 1.5 MB or smaller so the page stays fast.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result);
        onFeedback('Hero banner updated.');
      }
    };
    reader.readAsDataURL(file);
  };

  // Preview values reflect effective rendering on PortalGatewayPage.
  const previewAccent = selectedSchool?.pageDesign?.accent ?? siteDesign.defaultAccent;
  const previewEyebrow =
    selectedSchool?.pageDesign?.heroEyebrow ||
    siteDesign.heroEyebrow ||
    (activeSchool ? `${activeSchool.activeSchoolYear} · ${activeSchool.activePeriod}` : 'Official Portal');
  const previewHeadline =
    selectedSchool?.pageDesign?.heroHeadline ||
    siteDesign.heroHeadline ||
    'Select your access portal';
  const previewSubtitle =
    selectedSchool?.pageDesign?.heroSubtitle ?? siteDesign.heroSubtitle;
  const previewImage =
    selectedSchool?.pageDesign?.heroImageDataUrl !== undefined
      ? selectedSchool.pageDesign.heroImageDataUrl
      : siteDesign.heroImageDataUrl;

  return (
    <div className="space-y-5">
      {/* Scope selector: Whole Site vs Individual School */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-muted/40 p-3">
        <div className="flex items-center gap-2 text-xs font-medium text-ink">
          <Palette className="h-4 w-4 text-navy" aria-hidden="true" />
          <span>Editing scope</span>
        </div>
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          aria-label="Choose global site or specific school"
          className="min-h-[36px] rounded-md border border-line-strong bg-surface px-2.5 text-xs font-medium text-ink"
        >
          <option value="global">Global Site Default (all schools)</option>
          {schools.map((s) => (
            <option key={s.id} value={s.schoolSlug}>
              educore.{s.schoolSlug} — {s.schoolName}
            </option>
          ))}
        </select>
      </div>

      {/* Live Hero Preview */}
      <div
        data-accent={previewAccent}
        className="overflow-hidden rounded-xl border border-line bg-canvas"
      >
        <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
        <div className="relative p-5 text-center">
          {previewImage && (
            <>
              <img
                src={previewImage}
                alt="Hero preview"
                className="absolute inset-0 h-full w-full object-cover opacity-20"
              />
              <div className="absolute inset-0 bg-canvas/55" aria-hidden="true" />
            </>
          )}
          <div className="relative z-10">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-navy">
              {previewEyebrow}
            </p>
            <p className="mt-1.5 font-display text-xl font-semibold text-ink">
              {previewHeadline}
            </p>
            {previewSubtitle && (
              <p className="mx-auto mt-1 max-w-sm text-xs text-ink-secondary">
                {previewSubtitle}
              </p>
            )}
            <div className="mx-auto mt-2.5 h-[2px] w-10 bg-gold/80" aria-hidden="true" />
          </div>
        </div>
      </div>

      {scope === 'global' ? (
        <div className="space-y-4">
          <AccentSwatchPicker
            label="Default site accent color"
            value={siteDesign.defaultAccent}
            onChange={(defaultAccent) => {
              updateSiteDesign({ defaultAccent });
              onFeedback('Global accent updated.');
            }}
          />

          <div className="grid gap-3">
            <div>
              <label htmlFor="site-eyebrow" className="block text-xs font-medium text-ink">
                Hero eyebrow text (blank = active school year)
              </label>
              <input
                id="site-eyebrow"
                type="text"
                value={siteDesign.heroEyebrow}
                onChange={(e) => updateSiteDesign({ heroEyebrow: e.target.value })}
                placeholder="e.g. Official Multi-School Portal"
                className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="site-headline" className="block text-xs font-medium text-ink">
                Hero headline
              </label>
              <input
                id="site-headline"
                type="text"
                value={siteDesign.heroHeadline}
                onChange={(e) => updateSiteDesign({ heroHeadline: e.target.value })}
                placeholder="Select your access portal"
                className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="site-subtitle" className="block text-xs font-medium text-ink">
                Hero subtitle (optional)
              </label>
              <input
                id="site-subtitle"
                type="text"
                value={siteDesign.heroSubtitle}
                onChange={(e) => updateSiteDesign({ heroSubtitle: e.target.value })}
                placeholder="A calm, unified space for students, faculty, and admissions."
                className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="site-footer" className="block text-xs font-medium text-ink">
                Global footer tagline (optional)
              </label>
              <input
                id="site-footer"
                type="text"
                value={siteDesign.footerTagline}
                onChange={(e) => updateSiteDesign({ footerTagline: e.target.value })}
                placeholder="Powered by EduCore"
                className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-muted/30 p-3">
            <div className="text-xs">
              <p className="font-medium text-ink">Global hero banner image</p>
              <p className="text-ink-muted">PNG, JPEG, or WebP · max 1.5 MB</p>
            </div>
            <div className="flex gap-2">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload banner
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) =>
                    readImageFile(e, (heroImageDataUrl) => updateSiteDesign({ heroImageDataUrl }))
                  }
                  className="sr-only"
                />
              </label>
              {siteDesign.heroImageDataUrl && (
                <button
                  type="button"
                  onClick={() => updateSiteDesign({ heroImageDataUrl: null })}
                  className="min-h-[36px] rounded-md border border-line-strong px-2.5 text-xs text-ink-secondary hover:bg-surface-muted"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <label className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-md border border-line px-3 text-xs font-medium text-ink">
            <span>Show registered school links on landing page</span>
            <input
              type="checkbox"
              checked={siteDesign.showSchoolDirectoryOnLanding}
              onChange={(e) =>
                updateSiteDesign({ showSchoolDirectoryOnLanding: e.target.checked })
              }
              className="h-4 w-4 accent-navy"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              resetSiteDesign();
              onFeedback('Global hero design reset to defaults.');
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset global hero to defaults
          </button>
        </div>
      ) : (
        selectedSchool && (
          <div className="space-y-4">
            <p className="text-xs text-ink-secondary">
              Customizing <strong>{selectedSchool.schoolName}</strong> (
              <span className="font-mono">educore.{selectedSchool.schoolSlug}</span>). Schools can
              also edit these same options from their own <strong>/admin</strong> portal.
            </p>

            <AccentSwatchPicker
              label="School brand accent"
              value={selectedSchool.pageDesign?.accent ?? siteDesign.defaultAccent}
              onChange={(accent) => {
                updateSchoolPageDesign(selectedSchool.schoolSlug, { accent });
                onFeedback(`Updated accent for educore.${selectedSchool.schoolSlug}.`);
              }}
            />

            <div className="grid gap-3">
              <div>
                <label className="block text-xs font-medium text-ink">
                  School hero eyebrow (blank = global/school year)
                </label>
                <input
                  type="text"
                  value={selectedSchool.pageDesign?.heroEyebrow ?? ''}
                  onChange={(e) =>
                    updateSchoolPageDesign(selectedSchool.schoolSlug, {
                      heroEyebrow: e.target.value,
                    })
                  }
                  placeholder="Inherit site default"
                  className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink">
                  School hero headline
                </label>
                <input
                  type="text"
                  value={selectedSchool.pageDesign?.heroHeadline ?? ''}
                  onChange={(e) =>
                    updateSchoolPageDesign(selectedSchool.schoolSlug, {
                      heroHeadline: e.target.value,
                    })
                  }
                  placeholder="Inherit site default"
                  className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink">
                  School hero subtitle
                </label>
                <input
                  type="text"
                  value={selectedSchool.pageDesign?.heroSubtitle ?? ''}
                  onChange={(e) =>
                    updateSchoolPageDesign(selectedSchool.schoolSlug, {
                      heroSubtitle: e.target.value,
                    })
                  }
                  placeholder="Welcome message for students, faculty & applicants"
                  className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-muted/30 p-3">
              <div className="text-xs">
                <p className="font-medium text-ink">School hero banner image</p>
                <p className="text-ink-muted">Overrides global banner on this school page</p>
              </div>
              <div className="flex gap-2">
                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) =>
                      readImageFile(e, (heroImageDataUrl) =>
                        updateSchoolPageDesign(selectedSchool.schoolSlug, { heroImageDataUrl }),
                      )
                    }
                    className="sr-only"
                  />
                </label>
                {selectedSchool.pageDesign?.heroImageDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateSchoolPageDesign(selectedSchool.schoolSlug, {
                        heroImageDataUrl: null,
                      })
                    }
                    className="min-h-[36px] rounded-md border border-line-strong px-2.5 text-xs text-ink-secondary hover:bg-surface-muted"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <label className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-md border border-line px-3 text-xs font-medium text-ink">
              <span>Hide other schools directory on this school&apos;s portal</span>
              <input
                type="checkbox"
                checked={Boolean(selectedSchool.pageDesign?.hideSchoolDirectory)}
                onChange={(e) =>
                  updateSchoolPageDesign(selectedSchool.schoolSlug, {
                    hideSchoolDirectory: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-navy"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                updateSchoolPageDesign(selectedSchool.schoolSlug, {
                  heroEyebrow: undefined,
                  heroHeadline: undefined,
                  heroSubtitle: undefined,
                  heroImageDataUrl: undefined,
                  accent: undefined,
                  hideSchoolDirectory: false,
                });
                onFeedback(`Reset educore.${selectedSchool.schoolSlug} design to global default.`);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Inherit all from global site
            </button>
          </div>
        )
      )}
    </div>
  );
}

interface HealthCheckResult {
  ok: boolean;
  status: number;
  latencyMs: number;
  checkedAt: string;
  detail: string;
}

/**
 * Optimization, browser storage breakdown, data integrity checks, and live API troubleshooting.
 */
export function OptimizeHealthTab({ onFeedback, onError }: TabFeedbackProps) {
  const {
    schools,
    masterUsers,
    masterAnnouncements,
    masterChatMessages,
    masterPrivateMessages,
    masterRepairOrphanedData,
    masterReloadFromStorage,
  } = useSchool();

  const [checking, setChecking] = useState(false);
  const [healthResult, setHealthResult] = useState<HealthCheckResult | null>(null);
  const [storageVersion, setStorageVersion] = useState(0);

  const storageBreakdown = useMemo(() => {
    const keys = [
      'educore_portal_schools_v2',
      'educore_portal_users_v2',
      'educore_portal_announcements_v2',
      'educore_portal_chat_v2',
      'educore_portal_private_chat_v2',
      SITE_DESIGN_STORAGE_KEY,
      ECR_TEMPLATES_STORAGE_KEY,
      SNAPSHOTS_STORAGE_KEY,
    ];
    let totalBytes = 0;
    const rows = keys.map((key) => {
      let bytes = 0;
      try {
        const val = window.localStorage.getItem(key);
        bytes = val ? new Blob([val]).size : 0;
      } catch {
        bytes = 0;
      }
      totalBytes += bytes;
      return { key, bytes };
    });
    return { rows, totalBytes, quotaApproxBytes: 5 * 1024 * 1024 };
  }, [storageVersion, schools.length, masterUsers.length]);

  const integrityAudit = useMemo(() => {
    const validSlugs = new Set(schools.map((s) => s.schoolSlug));
    const orphanedUsers = masterUsers.filter((u) => !validSlugs.has(u.schoolSlug)).length;
    const orphanedAnnouncements = masterAnnouncements.filter(
      (a) => !validSlugs.has(a.schoolSlug),
    ).length;
    const orphanedChats = masterChatMessages.filter((m) => !validSlugs.has(m.schoolSlug)).length;
    const orphanedDms = masterPrivateMessages.filter((m) => !validSlugs.has(m.schoolSlug)).length;
    const orphanedTemplates = loadAllEcrTemplates().filter(
      (t) => !validSlugs.has(t.schoolSlug),
    ).length;

    const schoolsWithoutAdmin = schools.filter(
      (s) =>
        !masterUsers.some(
          (u) => u.schoolSlug === s.schoolSlug && u.isActive && isAdminOrCoordinatorRole(u.role),
        ),
    );

    const totalOrphans =
      orphanedUsers + orphanedAnnouncements + orphanedChats + orphanedDms + orphanedTemplates;

    return {
      orphanedUsers,
      orphanedAnnouncements,
      orphanedChats,
      orphanedDms,
      orphanedTemplates,
      totalOrphans,
      schoolsWithoutAdmin,
    };
  }, [
    schools,
    masterUsers,
    masterAnnouncements,
    masterChatMessages,
    masterPrivateMessages,
    storageVersion,
  ]);

  const runHealthCheck = async () => {
    setChecking(true);
    const start = performance.now();
    try {
      const res = await fetch('/api/health', { headers: { 'X-Requested-With': 'EduCore' } });
      const latencyMs = Math.round(performance.now() - start);
      if (res.ok) {
        setHealthResult({
          ok: true,
          status: res.status,
          latencyMs,
          checkedAt: new Date().toLocaleTimeString(),
          detail: 'Express API responding normally.',
        });
      } else {
        setHealthResult({
          ok: false,
          status: res.status,
          latencyMs,
          checkedAt: new Date().toLocaleTimeString(),
          detail: `Server returned HTTP ${res.status}.`,
        });
      }
    } catch {
      setHealthResult({
        ok: false,
        status: 0,
        latencyMs: Math.round(performance.now() - start),
        checkedAt: new Date().toLocaleTimeString(),
        detail: 'Could not reach /api/health.',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleRepair = () => {
    const res = masterRepairOrphanedData();
    setStorageVersion((v) => v + 1);
    const total =
      res.usersRemoved +
      res.announcementsRemoved +
      res.chatsRemoved +
      res.dmsRemoved +
      res.templatesRemoved;
    if (total === 0) {
      onFeedback('No orphaned records found — data is clean.');
    } else {
      onFeedback(`Cleaned ${total} orphaned record(s) and compacted storage.`);
    }
  };

  const handleClearSnapshots = () => {
    try {
      window.localStorage.removeItem(SNAPSHOTS_STORAGE_KEY);
      setStorageVersion((v) => v + 1);
      onFeedback('Cleared saved grade snapshots to free browser storage.');
    } catch {
      onError('Could not clear grade snapshots.');
    }
  };

  const formatKb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
  const usagePct = Math.min(
    100,
    Math.round((storageBreakdown.totalBytes / storageBreakdown.quotaApproxBytes) * 100),
  );

  return (
    <div className="space-y-5">
      {/* Live Diagnostics */}
      <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <Activity className="h-3.5 w-3.5 text-navy" aria-hidden="true" />
            Troubleshooting &amp; Diagnostics
          </h3>
          <button
            type="button"
            disabled={checking}
            onClick={() => void runHealthCheck()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-navy px-3 text-xs font-medium text-white hover:bg-navy-hover disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
            {checking ? 'Testing…' : 'Test Server API'}
          </button>
        </div>

        <div className="grid gap-2 text-xs sm:grid-cols-2">
          <div className="rounded-md border border-line bg-surface-muted/35 px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wide text-ink-muted">
              Cloud Database
            </p>
            <p className="mt-0.5 font-semibold text-ink">
              {isSupabaseConfigured ? 'Supabase configured' : 'Local sandbox mode'}
            </p>
          </div>
          <div className="rounded-md border border-line bg-surface-muted/35 px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wide text-ink-muted">
              API Health
            </p>
            <p className="mt-0.5 font-semibold text-ink">
              {healthResult
                ? `${healthResult.ok ? 'OK' : 'Issue'} · HTTP ${healthResult.status} (${healthResult.latencyMs} ms)`
                : 'Not tested yet'}
            </p>
          </div>
        </div>
        {healthResult && (
          <p className="text-[11px] text-ink-secondary">
            {healthResult.detail} · Checked at {healthResult.checkedAt}
          </p>
        )}
      </section>

      {/* Integrity Audit */}
      <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <Wrench className="h-3.5 w-3.5 text-navy" aria-hidden="true" />
            Data Integrity Audit
          </h3>
          {integrityAudit.totalOrphans > 0 && (
            <button
              type="button"
              onClick={handleRepair}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md bg-navy px-3 text-xs font-medium text-white hover:bg-navy-hover"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Repair ({integrityAudit.totalOrphans})
            </button>
          )}
        </div>

        {integrityAudit.totalOrphans === 0 && integrityAudit.schoolsWithoutAdmin.length === 0 ? (
          <p className="flex items-center gap-2 rounded-md border border-verified/25 bg-verified-soft px-3 py-2.5 text-xs font-medium text-verified">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            All schools, users, messages, and ECR templates are healthy.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {integrityAudit.totalOrphans > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-review/30 bg-review-soft px-3 py-2.5 text-review">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  Found {integrityAudit.totalOrphans} orphaned record(s):{' '}
                  {integrityAudit.orphanedUsers} users, {integrityAudit.orphanedAnnouncements} memos,{' '}
                  {integrityAudit.orphanedChats} chats, {integrityAudit.orphanedDms} DMs,{' '}
                  {integrityAudit.orphanedTemplates} ECR templates.
                </p>
              </div>
            )}
            {integrityAudit.schoolsWithoutAdmin.map((s) => (
              <div
                key={s.id}
                className="flex items-start gap-2 rounded-md border border-review/30 bg-review-soft px-3 py-2.5 text-review"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  <strong>educore.{s.schoolSlug}</strong> has no active Admin or Coordinator. Add one
                  in the <strong>Tenants &amp; Users</strong> tab.
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Storage Optimization */}
      <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <HardDrive className="h-3.5 w-3.5 text-navy" aria-hidden="true" />
            Page Storage Optimization
          </h3>
          <span className="font-mono text-xs text-ink-secondary">
            {formatKb(storageBreakdown.totalBytes)} ({usagePct}% of ~5 MB)
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
          <div
            className={`h-full rounded-full transition-all ${
              usagePct > 80 ? 'bg-blocked' : usagePct > 55 ? 'bg-review' : 'bg-navy'
            }`}
            style={{ width: `${usagePct}%` }}
          />
        </div>

        <ul className="divide-y divide-line rounded-md border border-line text-xs">
          {storageBreakdown.rows.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-2 px-3 py-1.5">
              <span className="truncate font-mono text-[11px] text-ink-secondary">{r.key}</span>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink">
                {formatKb(r.bytes)}
              </span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              masterReloadFromStorage();
              setStorageVersion((v) => v + 1);
              onFeedback('Reloaded state fresh from browser storage.');
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reload from storage
          </button>
          <button
            type="button"
            onClick={handleClearSnapshots}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink-secondary hover:bg-blocked-soft hover:text-blocked"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear grade cache
          </button>
        </div>
      </section>
    </div>
  );
}
