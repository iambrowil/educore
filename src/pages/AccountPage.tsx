import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Moon, Sun } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { PasswordInput } from '../components/ui/PasswordInput';
import { useSchool } from '../features/school/SchoolContext';
import { useTheme } from '../features/theme/ThemeContext';

export function AccountPage() {
  const {
    settings,
    brandDomain,
    currentUser,
    updateOwnProfile,
    signOutSchool,
  } = useSchool();
  const { theme, setTheme } = useTheme();

  const [displayName, setDisplayName] = useState(currentUser?.displayName ?? '');
  const [username, setUsername] = useState(currentUser?.username ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser) {
      setDisplayName(currentUser.displayName);
      setUsername(currentUser.username);
    }
  }, [currentUser]);

  if (!currentUser) return null;

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setSaveError(null);
    setSaveMessage(null);

    if (newPassword && newPassword !== confirmPassword) {
      setSaveError('New password and confirmation do not match.');
      return;
    }

    setSaving(true);
    const result = await updateOwnProfile({
      displayName,
      username,
      currentPassword: newPassword ? currentPassword : undefined,
      newPassword: newPassword || undefined,
    });
    setSaving(false);

    if (!result.ok) {
      setSaveError(result.error ?? 'Could not save changes.');
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setSaveMessage(
      newPassword
        ? 'Profile and password updated.'
        : 'Profile details updated.',
    );
  };

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={`${brandDomain} · Account`}
        title="Account & Settings"
        description="Update your display name, unique username, password, and appearance preferences."
        action={
          <button
            type="button"
            onClick={signOutSchool}
            className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            Sign out
          </button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        {/* Edit Name / Username / Password */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Profile &amp; Credentials</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Your username is unique inside {settings.schoolName}. Leave the password fields blank
            to keep your current password.
          </p>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="acc-name" className="block text-xs font-medium text-ink">
                  Full name
                </label>
                <input
                  id="acc-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3.5 text-sm text-ink focus:border-navy focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="acc-username" className="block text-xs font-medium text-ink">
                  Unique username
                </label>
                <input
                  id="acc-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3.5 font-mono text-sm text-ink focus:border-navy focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-line pt-4">
              <p className="text-xs font-medium text-ink-muted">Change password (optional)</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="acc-cur-pw" className="block text-xs font-medium text-ink">
                    Current password
                  </label>
                  <PasswordInput
                    id="acc-cur-pw"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    wrapperClassName="mt-1"
                    className="block min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="acc-new-pw" className="block text-xs font-medium text-ink">
                    New password
                  </label>
                  <PasswordInput
                    id="acc-new-pw"
                    autoComplete="new-password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    wrapperClassName="mt-1"
                    className="block min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="acc-conf-pw" className="block text-xs font-medium text-ink">
                    Confirm new
                  </label>
                  <PasswordInput
                    id="acc-conf-pw"
                    autoComplete="new-password"
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    wrapperClassName="mt-1"
                    className="block min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {saveError && (
              <p
                role="alert"
                className="rounded-md border border-blocked/25 bg-blocked-soft px-3 py-2 text-xs font-medium text-blocked"
              >
                {saveError}
              </p>
            )}
            {saveMessage && (
              <p
                role="status"
                className="rounded-md border border-verified/25 bg-verified-soft px-3 py-2 text-xs font-medium text-verified"
              >
                {saveMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </form>
        </section>

        {/* Right column: Subjects & Theme */}
        <div className="space-y-6">
          <section className="rounded-lg border border-line bg-surface p-6">
            <h2 className="text-sm font-semibold text-ink">Appearance</h2>
            <p className="mt-1 text-xs text-ink-muted">Choose what feels easiest on your eyes.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border text-xs font-medium transition-colors ${
                  theme === 'light'
                    ? 'border-navy bg-navy text-white'
                    : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                <Sun className="h-4 w-4" aria-hidden="true" /> Light
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border text-xs font-medium transition-colors ${
                  theme === 'dark'
                    ? 'border-navy bg-navy text-white'
                    : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                <Moon className="h-4 w-4" aria-hidden="true" /> Dark
              </button>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <BookOpen className="h-4 w-4 text-navy" aria-hidden="true" />
              Subjects Handled ({currentUser.subjectsHandled.length})
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Role: <span className="font-medium capitalize text-ink-secondary">{currentUser.role}</span>
            </p>

            {currentUser.subjectsHandled.length === 0 ? (
              <p className="mt-4 text-xs leading-relaxed text-ink-secondary">
                No subjects assigned yet. Your school admin can assign multiple subjects from
                Admin Studio.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line text-sm">
                {currentUser.subjectsHandled.map((sub) => (
                  <li key={sub.id} className="py-2.5">
                    <p className="font-medium text-ink">{sub.subjectName}</p>
                    <p className="text-xs text-ink-muted">
                      {sub.gradeLevel} · {sub.sectionName}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
