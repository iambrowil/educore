import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/ui/PasswordInput';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import {
  passwordResetRequestSchema,
  signInSchema,
} from '../features/auth/authSchemas';

type AuthFormMode = 'sign-in' | 'forgot-password';

function getSafeReturnPath(state: unknown): string {
  if (
    state &&
    typeof state === 'object' &&
    'from' in state &&
    typeof (state as { from?: unknown }).from === 'string'
  ) {
    const candidate = (state as { from: string }).from;
    if (candidate.startsWith('/') && !candidate.startsWith('//')) {
      return candidate;
    }
  }
  return '/account';
}

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isConfigured, user, signIn, requestPasswordReset } = useAuth();

  const [mode, setMode] = useState<AuthFormMode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  if (user) {
    return <Navigate to={getSafeReturnPath(location.state)} replace />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setInfoMessage(null);
    setFieldErrors({});

    if (mode === 'forgot-password') {
      const parsed = passwordResetRequestSchema.safeParse({ email });
      if (!parsed.success) {
        const nextErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? 'email');
          nextErrors[key] = issue.message;
        }
        setFieldErrors(nextErrors);
        return;
      }

      setSubmitting(true);
      const result = await requestPasswordReset(parsed.data.email);
      setSubmitting(false);

      if (!result.ok) {
        setFormError(result.error ?? 'Could not request password reset.');
        return;
      }
      setInfoMessage(result.message ?? 'Check your email for recovery instructions.');
      return;
    }

    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    const result = await signIn(parsed.data.email, parsed.data.password);
    setSubmitting(false);

    if (!result.ok) {
      setFormError(result.error ?? 'Unable to sign in.');
      return;
    }

    navigate(getSafeReturnPath(location.state), { replace: true });
  };

  return (
    <div className="mx-auto w-full max-w-[460px] space-y-6 py-4 sm:py-8">
      <div>
        <Link
          to="/"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-navy hover:text-navy-hover"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Overview
        </Link>
      </div>

      <section className="rounded-lg border border-line bg-surface p-6 sm:p-8">
        <div className="border-b border-line pb-5">
          <p className="text-xs font-medium text-ink-muted">
            EduCore · Staff Authentication (Phase 1D)
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold text-ink">
            {mode === 'sign-in' ? 'Sign in to EduCore' : 'Reset your password'}
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            {mode === 'sign-in'
              ? 'Use your school staff account issued through Supabase Auth.'
              : 'Enter your staff email address to receive a password recovery link.'}
          </p>
        </div>

        {!isConfigured && (
          <div
            role="note"
            className="mt-5 rounded-md border border-review/25 bg-review-soft p-4 text-xs leading-relaxed text-review"
          >
            <p className="font-semibold">Supabase environment variables not configured</p>
            <p className="mt-1">
              Set <span className="font-mono">VITE_SUPABASE_URL</span> and{' '}
              <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> to activate live sign-in. No demo or bypass passwords exist.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-ink">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@school.edu.ph"
              className="mt-1.5 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:border-navy focus:outline-none"
            />
            {fieldErrors.email && (
              <p className="mt-1 text-xs font-medium text-blocked">{fieldErrors.email}</p>
            )}
          </div>

          {mode === 'sign-in' && (
            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-ink">
                Password
              </label>
              <PasswordInput
                id="auth-password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimum 8 characters"
                wrapperClassName="mt-1.5"
                className="block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:border-navy focus:outline-none"
              />
              {fieldErrors.password && (
                <p className="mt-1 text-xs font-medium text-blocked">{fieldErrors.password}</p>
              )}
            </div>
          )}

          {formError && (
            <p role="alert" className="rounded-md border border-blocked/25 bg-blocked-soft px-3.5 py-2.5 text-xs font-medium text-blocked">
              {formError}
            </p>
          )}

          {infoMessage && (
            <p role="status" className="rounded-md border border-verified/25 bg-verified-soft px-3.5 py-2.5 text-xs font-medium text-verified">
              {infoMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[44px] w-full items-center justify-center rounded-md bg-navy px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
          >
            {submitting
              ? mode === 'sign-in'
                ? 'Signing in…'
                : 'Sending link…'
              : mode === 'sign-in'
                ? 'Sign in'
                : 'Send recovery link'}
          </button>
        </form>

        <div className="mt-5 border-t border-line pt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setMode((prev) => (prev === 'sign-in' ? 'forgot-password' : 'sign-in'));
              setFormError(null);
              setFieldErrors({});
              setInfoMessage(null);
            }}
            className="min-h-[40px] text-xs font-medium text-navy hover:text-navy-hover"
          >
            {mode === 'sign-in' ? 'Forgot password?' : 'Return to sign in'}
          </button>
        </div>
      </section>
    </div>
  );
}
