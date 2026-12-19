import { useEffect, useState, type FormEvent } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { updateDisplayNameSchema } from '../features/auth/authSchemas';

export function AccountPage() {
  const {
    user,
    profile,
    memberships,
    activeMembership,
    activePermissions,
    dataError,
    setActiveSchoolId,
    updateDisplayName,
    signOut,
  } = useAuth();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.display_name ?? '');
  }, [profile?.display_name]);

  const handleSaveName = async (event: FormEvent) => {
    event.preventDefault();
    setSaveError(null);
    setSaveMessage(null);

    const parsed = updateDisplayNameSchema.safeParse({ displayName });
    if (!parsed.success) {
      setSaveError(parsed.error.issues[0]?.message ?? 'Invalid display name.');
      return;
    }

    setSaving(true);
    const result = await updateDisplayName(parsed.data.displayName);
    setSaving(false);

    if (!result.ok) {
      setSaveError(result.error ?? 'Could not save changes.');
      return;
    }
    setSaveMessage(result.message ?? 'Saved.');
  };

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Authenticated Staff Session"
        title="Account & School Membership"
        description="Inspect your active profile, school memberships, and database-enforced permissions loaded directly from Supabase Row Level Security."
        action={
          <button
            type="button"
            onClick={() => {
              void signOut();
            }}
            className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            Sign out
          </button>
        }
      />

      {dataError && (
        <div
          role="alert"
          className="rounded-lg border border-blocked/25 bg-blocked-soft p-4 text-sm text-blocked"
        >
          {dataError}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile Card */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Profile</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Email and account activation status are protected by database triggers.
          </p>

          <form onSubmit={handleSaveName} className="mt-5 space-y-4">
            <div>
              <label htmlFor="profile-email" className="block text-xs font-medium text-ink-muted">
                Email address
              </label>
              <p
                id="profile-email"
                className="mt-1 font-mono text-sm text-ink"
              >
                {profile?.email ?? user?.email ?? '—'}
              </p>
            </div>

            <div>
              <label htmlFor="profile-display-name" className="block text-sm font-medium text-ink">
                Display name
              </label>
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                disabled={!profile}
                className="mt-1.5 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
            </div>

            {saveError && (
              <p role="alert" className="text-xs font-medium text-blocked">{saveError}</p>
            )}
            {saveMessage && (
              <p role="status" className="text-xs font-medium text-verified">{saveMessage}</p>
            )}

            <button
              type="submit"
              disabled={saving || !profile}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save display name'}
            </button>
          </form>
        </section>

        {/* Active School Membership */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Active School Membership</h2>

          {memberships.length === 0 ? (
            <p className="mt-3 text-sm text-ink-secondary">
              No active school membership is assigned to your account yet. Contact your school administrator to link your profile to a school and role.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {memberships.length > 1 && (
                <div>
                  <label htmlFor="school-switcher" className="block text-xs font-medium text-ink-muted">
                    Active school
                  </label>
                  <select
                    id="school-switcher"
                    value={activeMembership?.school_id ?? ''}
                    onChange={(event) => setActiveSchoolId(event.target.value)}
                    className="mt-1.5 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none"
                  >
                    {memberships.map((mem) => (
                      <option key={mem.id} value={mem.school_id}>
                        {mem.school.name} ({mem.school.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeMembership && (
                <div className="space-y-2 border-t border-line pt-4 text-sm">
                  <p className="font-semibold text-ink">{activeMembership.school.name}</p>
                  <p className="text-xs text-ink-muted">
                    {activeMembership.school.code} · {activeMembership.school.school_type} ·{' '}
                    {activeMembership.school.timezone}
                  </p>
                  <p className="pt-2 text-xs font-medium text-ink">Assigned roles</p>
                  <p className="text-sm text-ink-secondary">
                    {activeMembership.roles.length > 0
                      ? activeMembership.roles.map((r) => r.label).join(' · ')
                      : 'No active role assigned'}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Effective Permissions (display only; real checks run in RLS & API) */}
      <section className="rounded-lg border border-line bg-surface p-6">
        <h2 className="text-base font-semibold text-ink">Effective Permissions</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Shown for reference only. All actual authorization checks run inside PostgreSQL RLS and future backend API endpoints.
        </p>

        {activePermissions.length === 0 ? (
          <p className="mt-4 text-sm text-ink-secondary">No permissions active in the selected school.</p>
        ) : (
          <p className="mt-4 font-mono text-xs leading-relaxed text-ink-secondary">
            {activePermissions.join(' · ')}
          </p>
        )}
      </section>
    </div>
  );
}
