import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PasswordInput } from '../components/ui/PasswordInput';
import { useAuth } from '../features/auth/AuthContext';
import { updatePasswordSchema } from '../features/auth/authSchemas';

export function ResetPasswordPage() {
  const { isConfigured, user, updatePassword } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setFieldErrors({});

    const parsed = updatePasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'password');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    const result = await updatePassword(parsed.data.password);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error ?? 'Could not update password.');
      return;
    }

    setSuccess(result.message ?? 'Password updated.');
    setPassword('');
    setConfirmPassword('');
  };

  return (
    <div className="mx-auto w-full max-w-[460px] py-4 sm:py-8">
      <section className="rounded-lg border border-line bg-surface p-6 sm:p-8">
        <div className="border-b border-line pb-5">
          <p className="text-xs font-medium text-ink-muted">Account Recovery</p>
          <h1 className="mt-1.5 text-2xl font-semibold text-ink">Set a new password</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Choose a strong password for your EduCore staff account.
          </p>
        </div>

        {!isConfigured || !user ? (
          <div className="mt-5 space-y-4 text-sm text-ink-secondary">
            <p>
              {isConfigured
                ? 'Open this page from the password recovery email sent by Supabase Auth to establish a recovery session.'
                : 'Supabase Auth environment variables are not configured in this preview yet.'}
            </p>
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover"
            >
              Go to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="new-password" className="block text-sm font-medium text-ink">
                New password
              </label>
              <PasswordInput
                id="new-password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                wrapperClassName="mt-1.5"
                className="block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink focus:border-navy focus:outline-none"
              />
              {fieldErrors.password && (
                <p className="mt-1 text-xs font-medium text-blocked">{fieldErrors.password}</p>
              )}
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-sm font-medium text-ink">
                Confirm new password
              </label>
              <PasswordInput
                id="confirm-password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                wrapperClassName="mt-1.5"
                className="block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink focus:border-navy focus:outline-none"
              />
              {fieldErrors.confirmPassword && (
                <p className="mt-1 text-xs font-medium text-blocked">
                  {fieldErrors.confirmPassword}
                </p>
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-md border border-blocked/25 bg-blocked-soft px-3.5 py-2.5 text-xs font-medium text-blocked">
                {error}
              </p>
            )}

            {success && (
              <div role="status" className="space-y-3 rounded-md border border-verified/25 bg-verified-soft px-3.5 py-3 text-xs text-verified">
                <p className="font-medium">{success}</p>
                <Link to="/account" className="inline-block font-semibold underline">
                  Continue to Account
                </Link>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center rounded-md bg-navy px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
            >
              {submitting ? 'Updating…' : 'Update password'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
