import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Check,
  Copy,
  KeyRound,
  Lock,
  Moon,
  Palette,
  Settings2,
  ShieldCheck,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { MasterControlTab } from '../admin/MasterControlTab';
import { OptimizeHealthTab, SiteHeroTab } from './DeveloperToolsTabs';
import { PasswordInput } from '../ui/PasswordInput';
import { useDeveloper } from '../../features/school/DeveloperContext';
import { useSchool } from '../../features/school/SchoolContext';
import { useTheme } from '../../features/theme/ThemeContext';

const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_LOGO_BYTES = 1.5 * 1024 * 1024;

type DevTab = 'tenants' | 'site' | 'optimize' | 'school';

/**
 * Hidden Original Owner / Developer Console.
 * Renders zero visible buttons anywhere in the application UI.
 * Opens strictly via Ctrl+Shift+Alt+D, 5 rapid clicks on the muted footer text, or /dev.
 */
export function DeveloperConsoleHost() {
  const {
    isOpen,
    isUnlocked,
    status,
    loadingStatus,
    closeDeveloper,
    setupInitialPasscode,
    unlockWithPasscode,
    lockDeveloper,
  } = useDeveloper();

  const {
    settings,
    brandDomain,
    currentUser,
    activeSchool,
    updateSettings,
    updateReportFormat,
  } = useSchool();
  const { theme, setTheme } = useTheme();

  // Passcode gate state
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Console tabs & feedback
  const [tab, setTab] = useState<DevTab>('tenants');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedPortal, setCopiedPortal] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setPasscode('');
      setConfirmPasscode('');
      setAuthError(null);
      setFeedback(null);
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function onEsc(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeDeveloper();
      }
    }
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, closeDeveloper]);

  if (!isOpen) return null;

  const isFirstRunSetup = !status.configured && !status.claimed;

  const handleAuthSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError(null);

    if (isFirstRunSetup) {
      if (passcode.trim().length < 8) {
        setAuthError('Choose a developer passcode of at least 8 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError('Passcodes do not match.');
        return;
      }
      setSubmittingAuth(true);
      const res = await setupInitialPasscode(passcode);
      setSubmittingAuth(false);
      if (!res.ok) {
        setAuthError(res.error ?? 'Could not initialize developer passcode.');
        return;
      }
      setPasscode('');
      setConfirmPasscode('');
      return;
    }

    setSubmittingAuth(true);
    const res = await unlockWithPasscode(passcode);
    setSubmittingAuth(false);
    if (!res.ok) {
      setAuthError(res.error ?? 'Incorrect developer passcode.');
      return;
    }
    setPasscode('');
  };

  // Locked state: sleek crimson/parchment Developer Passcode Gate
  if (!isUnlocked) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 print:hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Developer Verification"
      >
        <div
          className="fixed inset-0 bg-ink/45 backdrop-blur-[2px]"
          onClick={closeDeveloper}
          aria-hidden="true"
        />

        <div className="relative z-10 w-full max-w-md overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
          <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-soft text-navy">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-semibold text-ink">
                  Developer Access
                </h2>
                <p className="font-mono text-[11px] text-ink-muted">
                  Original owner verification
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeDeveloper}
              aria-label="Close developer dialog"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4 px-6 py-5">
            {loadingStatus ? (
              <p className="text-xs text-ink-muted">Checking server verification status…</p>
            ) : isFirstRunSetup ? (
              <p className="text-xs leading-relaxed text-ink-secondary">
                No server passcode is configured yet. Create a one-time developer passcode for this
                running session, and set{' '}
                <span className="font-mono font-medium">DEVELOPER_PASSCODE</span> in your
                environment secrets before deploying publicly.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-ink-secondary">
                Enter the owner developer passcode to manage tenants, users, site hero design,
                diagnostics, and backups.
              </p>
            )}

            {authError && (
              <p
                role="alert"
                className="rounded-md border border-blocked/25 bg-blocked-soft px-3 py-2 text-xs font-medium text-blocked"
              >
                {authError}
              </p>
            )}

            <div>
              <label htmlFor="dev-passcode" className="block text-xs font-medium text-ink">
                {isFirstRunSetup ? 'Create developer passcode (8+ chars)' : 'Developer passcode'}
              </label>
              <div className="mt-1">
                <PasswordInput
                  id="dev-passcode"
                  required
                  autoFocus
                  autoComplete={isFirstRunSetup ? 'new-password' : 'current-password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter passcode"
                  className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                />
              </div>
            </div>

            {isFirstRunSetup && (
              <div>
                <label htmlFor="dev-passcode-confirm" className="block text-xs font-medium text-ink">
                  Confirm passcode
                </label>
                <div className="mt-1">
                  <PasswordInput
                    id="dev-passcode-confirm"
                    required
                    autoComplete="new-password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeDeveloper}
                className="min-h-[40px] rounded-md border border-line-strong px-4 text-xs font-medium text-ink-secondary hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingAuth || loadingStatus}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-navy px-4 text-xs font-medium text-white hover:bg-navy-hover disabled:opacity-60"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {submittingAuth
                  ? 'Verifying…'
                  : isFirstRunSetup
                    ? 'Set & Unlock'
                    : 'Unlock Console'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Unlocked Developer Console drawer
  const portalPath = `/s/${settings.schoolSlug}`;
  const fullPortalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${portalPath}` : portalPath;

  const handleCopyPortalUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullPortalUrl);
      setCopiedPortal(true);
      setTimeout(() => setCopiedPortal(false), 2000);
    } catch {
      setFeedback(`Portal link: ${fullPortalUrl}`);
    }
  };

  const handleLogoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setFeedback(null);
    const file = event.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      setErrorMsg('Please choose a PNG, JPEG, or WebP logo image.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setErrorMsg('Logo image must be 1.5 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateReportFormat({ logoDataUrl: reader.result });
        setFeedback('School logo updated.');
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleReferenceTemplate = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    updateReportFormat({ attachedTemplateName: file.name });
    setFeedback(`Attached format reference: ${file.name}`);
    event.target.value = '';
  };

  const tabs: Array<{ id: DevTab; label: string; icon: typeof ShieldCheck }> = [
    { id: 'tenants', label: 'Tenants & Users', icon: ShieldCheck },
    { id: 'site', label: 'Site & Hero', icon: Palette },
    { id: 'optimize', label: 'Optimize', icon: Activity },
    ...(activeSchool
      ? [{ id: 'school' as const, label: 'Active School', icon: Settings2 }]
      : []),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Developer Console"
    >
      <div
        className="fixed inset-0 bg-ink/40 backdrop-blur-[1px]"
        onClick={closeDeveloper}
        aria-hidden="true"
      />

      <div className="relative z-10 flex h-full w-full max-w-[640px] flex-col border-l border-line bg-surface shadow-xl">
        {/* Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-5">
          <div className="min-w-0">
            <p className="truncate font-mono text-[11px] font-medium text-navy">
              {brandDomain} · owner mode
            </p>
            <h2 className="font-display text-base font-semibold text-ink">
              Developer Console
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void lockDeveloper()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-line-strong bg-canvas px-2.5 text-xs font-medium text-ink-secondary hover:border-navy hover:text-navy"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Lock
            </button>
            <button
              type="button"
              onClick={closeDeveloper}
              aria-label="Close Developer Console"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-muted hover:text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex shrink-0 overflow-x-auto border-b border-line px-5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setFeedback(null);
                  setErrorMsg(null);
                }}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-medium transition-colors sm:text-sm ${
                  active
                    ? 'border-navy text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {!status.configured && (
            <p className="rounded-md border border-gold/40 bg-surface-muted px-3 py-2 text-[11px] leading-relaxed text-ink-secondary">
              Session passcode is stored in server memory only. Add{' '}
              <span className="font-mono font-semibold">DEVELOPER_PASSCODE</span> in your hosting
              secrets before public deployment.
            </p>
          )}
          {errorMsg && (
            <p
              role="alert"
              className="rounded-md border border-blocked/25 bg-blocked-soft px-3 py-2 text-xs font-medium text-blocked"
            >
              {errorMsg}
            </p>
          )}
          {feedback && (
            <p
              role="status"
              className="rounded-md border border-verified/25 bg-verified-soft px-3 py-2 text-xs font-medium text-verified"
            >
              {feedback}
            </p>
          )}

          {tab === 'tenants' && (
            <MasterControlTab
              onFeedback={(msg) => {
                setErrorMsg(null);
                setFeedback(msg);
              }}
              onError={(msg) => {
                setFeedback(null);
                setErrorMsg(msg || null);
              }}
            />
          )}

          {tab === 'site' && (
            <SiteHeroTab
              onFeedback={(msg) => {
                setErrorMsg(null);
                setFeedback(msg);
              }}
              onError={(msg) => {
                setFeedback(null);
                setErrorMsg(msg || null);
              }}
            />
          )}

          {tab === 'optimize' && (
            <OptimizeHealthTab
              onFeedback={(msg) => {
                setErrorMsg(null);
                setFeedback(msg);
              }}
              onError={(msg) => {
                setFeedback(null);
                setErrorMsg(msg || null);
              }}
            />
          )}

          {tab === 'school' && activeSchool && (
            <div className="space-y-5">
              <div className="rounded-lg border border-navy/20 bg-navy-soft/50 p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-navy">
                  Active School Portal
                </p>
                <p className="mt-1 truncate font-mono text-sm font-semibold text-ink">
                  {brandDomain}
                </p>
                <p className="mt-1 truncate font-mono text-xs text-ink-muted">
                  {brandDomain}/student · /faculty · /applicants
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPortalUrl()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
                  >
                    {copiedPortal ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
                        Copied link
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy portal link
                      </>
                    )}
                  </button>
                  {currentUser && (
                    <Link
                      to="/admin"
                      onClick={closeDeveloper}
                      className="inline-flex min-h-[34px] items-center rounded-md bg-navy px-3 text-xs font-medium text-white hover:bg-navy-hover"
                    >
                      Open /admin console
                    </Link>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="dev-adm-slug" className="block text-xs font-medium text-ink">
                    School handle
                  </label>
                  <div className="mt-1 flex min-h-[40px] items-center rounded-md border border-line-strong bg-surface px-3">
                    <span className="select-none font-mono text-xs text-ink-muted">educore.</span>
                    <input
                      id="dev-adm-slug"
                      type="text"
                      value={settings.schoolSlug}
                      onChange={(e) => updateSettings({ schoolSlug: e.target.value })}
                      className="w-full bg-transparent font-mono text-xs text-ink focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="dev-adm-name" className="block text-xs font-medium text-ink">
                    School display name
                  </label>
                  <input
                    id="dev-adm-name"
                    type="text"
                    value={settings.schoolName}
                    onChange={(e) => updateSettings({ schoolName: e.target.value })}
                    className="mt-1 block min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="dev-adm-sy" className="block text-xs font-medium text-ink">
                    Active school year
                  </label>
                  <input
                    id="dev-adm-sy"
                    type="text"
                    value={settings.activeSchoolYear}
                    onChange={(e) => updateSettings({ activeSchoolYear: e.target.value })}
                    className="mt-1 block min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="dev-adm-period" className="block text-xs font-medium text-ink">
                    Active grading period
                  </label>
                  <input
                    id="dev-adm-period"
                    type="text"
                    value={settings.activePeriod}
                    onChange={(e) => updateSettings({ activePeriod: e.target.value })}
                    className="mt-1 block min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-xs text-ink"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-line pt-4">
                <p className="text-xs font-medium text-ink-muted">Official Report Format &amp; Logo</p>
                <div className="flex flex-wrap items-center gap-3">
                  {settings.reportFormat.logoDataUrl ? (
                    <img
                      src={settings.reportFormat.logoDataUrl}
                      alt="School logo preview"
                      className="h-12 w-12 rounded-md border border-line object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-md border border-dashed border-line-strong text-[11px] text-ink-muted">
                      Logo
                    </div>
                  )}
                  <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoUpload}
                      className="sr-only"
                    />
                  </label>
                  <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                    Attach reference
                    <input
                      type="file"
                      accept=".pdf,.xlsx,.docx,.png,.jpg,.jpeg"
                      onChange={handleReferenceTemplate}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Header line 1"
                    value={settings.reportFormat.headerLine1}
                    onChange={(e) => updateReportFormat({ headerLine1: e.target.value })}
                    className="min-h-[38px] rounded-md border border-line-strong bg-surface px-3 text-xs text-ink"
                  />
                  <input
                    type="text"
                    placeholder="Header line 2"
                    value={settings.reportFormat.headerLine2}
                    onChange={(e) => updateReportFormat({ headerLine2: e.target.value })}
                    className="min-h-[38px] rounded-md border border-line-strong bg-surface px-3 text-xs text-ink"
                  />
                  <input
                    type="text"
                    placeholder="Division / District"
                    value={settings.reportFormat.divisionLine}
                    onChange={(e) => updateReportFormat({ divisionLine: e.target.value })}
                    className="min-h-[38px] rounded-md border border-line-strong bg-surface px-3 text-xs text-ink"
                  />
                  <input
                    type="text"
                    placeholder="School ID code"
                    value={settings.reportFormat.schoolIdCode}
                    onChange={(e) => updateReportFormat({ schoolIdCode: e.target.value })}
                    className="min-h-[38px] rounded-md border border-line-strong bg-surface px-3 font-mono text-xs text-ink"
                  />
                </div>
              </div>

              <div className="space-y-2.5 border-t border-line pt-4">
                <p className="text-xs font-medium text-ink-muted">Preview Theme</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-2 rounded-md border text-xs font-medium ${
                      theme === 'light'
                        ? 'border-navy bg-navy text-white'
                        : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" /> Light mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-2 rounded-md border text-xs font-medium ${
                      theme === 'dark'
                        ? 'border-navy bg-navy text-white'
                        : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" /> Dark mode
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
