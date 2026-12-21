import type { ChangeEvent } from 'react';
import { Palette, RotateCcw, Upload } from 'lucide-react';
import { useSchool } from '../../features/school/SchoolContext';
import { SITE_ACCENT_OPTIONS } from '../../features/school/schoolTypes';

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;

interface SchoolPageDesignCardProps {
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

/**
 * Gives each school/tenant admin freedom to customize their own educore.<school> portal landing page
 * (brand accent color, hero eyebrow/headline/subtitle, banner image, and directory visibility).
 */
export function SchoolPageDesignCard({ onFeedback, onError }: SchoolPageDesignCardProps) {
  const { settings, siteDesign, activeSchool, brandDomain, updateSchoolPageDesign } = useSchool();
  if (!activeSchool) return null;

  const design = activeSchool.pageDesign ?? {};
  const effectiveAccent = design.accent ?? siteDesign.defaultAccent;

  const handleBannerUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      onError('Upload a PNG, JPEG, or WebP banner image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onError('Banner image must be 1.5 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSchoolPageDesign(settings.schoolSlug, { heroImageDataUrl: reader.result });
        onFeedback('School portal banner updated.');
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <section className="space-y-4 rounded-lg border border-line bg-surface p-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <Palette className="h-4 w-4 text-navy" aria-hidden="true" />
            Customize Your School Portal Page
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Design your own public entrance at{' '}
            <span className="font-mono text-ink-secondary">{brandDomain}</span> without affecting
            other schools.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            updateSchoolPageDesign(settings.schoolSlug, {
              heroEyebrow: undefined,
              heroHeadline: undefined,
              heroSubtitle: undefined,
              heroImageDataUrl: undefined,
              accent: undefined,
              hideSchoolDirectory: false,
            });
            onFeedback('School portal design reset to site default.');
          }}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset to default
        </button>
      </div>

      {/* Live preview */}
      <div
        data-accent={effectiveAccent}
        className="overflow-hidden rounded-xl border border-line bg-canvas"
      >
        <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
        <div className="relative px-5 py-6 text-center">
          {(design.heroImageDataUrl !== undefined
            ? design.heroImageDataUrl
            : siteDesign.heroImageDataUrl) && (
            <>
              <img
                src={
                  (design.heroImageDataUrl !== undefined
                    ? design.heroImageDataUrl
                    : siteDesign.heroImageDataUrl) ?? ''
                }
                alt="School portal banner preview"
                className="absolute inset-0 h-full w-full object-cover opacity-20"
              />
              <div className="absolute inset-0 bg-canvas/55" aria-hidden="true" />
            </>
          )}
          <div className="relative z-10">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-navy">
              {design.heroEyebrow?.trim() ||
                siteDesign.heroEyebrow.trim() ||
                `${settings.activeSchoolYear} · ${settings.activePeriod}`}
            </p>
            <p className="mt-1.5 font-display text-xl font-semibold text-ink">
              {design.heroHeadline?.trim() ||
                siteDesign.heroHeadline.trim() ||
                'Select your access portal'}
            </p>
            {(design.heroSubtitle?.trim() || siteDesign.heroSubtitle.trim()) && (
              <p className="mx-auto mt-1 max-w-md text-xs text-ink-secondary">
                {design.heroSubtitle?.trim() || siteDesign.heroSubtitle.trim()}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div>
            <p className="text-xs font-medium text-ink">Brand Accent Color</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {SITE_ACCENT_OPTIONS.map((opt) => {
                const active = effectiveAccent === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      updateSchoolPageDesign(settings.schoolSlug, { accent: opt.key });
                      onFeedback(`School accent set to ${opt.label}.`);
                    }}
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

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-muted/30 p-3 text-xs">
            <div>
              <p className="font-medium text-ink">Portal hero banner</p>
              <p className="text-ink-muted">PNG, JPEG, or WebP · max 1.5 MB</p>
            </div>
            <div className="flex gap-2">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 font-medium text-ink hover:bg-surface-muted">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload banner
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleBannerUpload}
                  className="sr-only"
                />
              </label>
              {design.heroImageDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    updateSchoolPageDesign(settings.schoolSlug, { heroImageDataUrl: null })
                  }
                  className="min-h-[36px] rounded-md border border-line-strong px-2.5 text-ink-secondary hover:bg-surface-muted"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <label className="flex min-h-[40px] cursor-pointer items-center justify-between rounded-md border border-line px-3 text-xs font-medium text-ink">
            <span>Show only our school (hide other schools links)</span>
            <input
              type="checkbox"
              checked={Boolean(design.hideSchoolDirectory)}
              onChange={(e) =>
                updateSchoolPageDesign(settings.schoolSlug, {
                  hideSchoolDirectory: e.target.checked,
                })
              }
              className="h-4 w-4 accent-navy"
            />
          </label>
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="school-hero-eyebrow" className="block text-xs font-medium text-ink">
              Custom eyebrow text
            </label>
            <input
              id="school-hero-eyebrow"
              type="text"
              value={design.heroEyebrow ?? ''}
              onChange={(e) =>
                updateSchoolPageDesign(settings.schoolSlug, { heroEyebrow: e.target.value })
              }
              placeholder="e.g. Excellence in Faith and Service"
              className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="school-hero-headline" className="block text-xs font-medium text-ink">
              Custom hero headline
            </label>
            <input
              id="school-hero-headline"
              type="text"
              value={design.heroHeadline ?? ''}
              onChange={(e) =>
                updateSchoolPageDesign(settings.schoolSlug, { heroHeadline: e.target.value })
              }
              placeholder={`Welcome to ${settings.schoolName}`}
              className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="school-hero-subtitle" className="block text-xs font-medium text-ink">
              Custom welcome subtitle
            </label>
            <input
              id="school-hero-subtitle"
              type="text"
              value={design.heroSubtitle ?? ''}
              onChange={(e) =>
                updateSchoolPageDesign(settings.schoolSlug, { heroSubtitle: e.target.value })
              }
              placeholder="Choose Student, Faculty, or Applicant access below."
              className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
