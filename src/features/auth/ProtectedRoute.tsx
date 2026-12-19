import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from './AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
  requiredPermission?: string;
  /**
   * When true, shows an honest setup-required screen instead of redirecting to
   * /login while Supabase environment variables are not configured yet.
   */
  allowSetupNotice?: boolean;
}

/**
 * UI-level route guard for smooth navigation and clear feedback.
 * Actual data security is ALWAYS enforced by Supabase RLS and server-side checks.
 */
export function ProtectedRoute({
  children,
  requiredPermission,
  allowSetupNotice = true,
}: ProtectedRouteProps) {
  const location = useLocation();
  const { isConfigured, isLoading, user, profile, hasPermission } = useAuth();

  if (!isConfigured && allowSetupNotice) {
    return (
      <div className="space-y-6">
        <PageHeader
          kicker="Phase 1D · Authentication Wiring Ready"
          title="Supabase Setup Required"
          description="Live staff sign-in and account controls are wired and waiting for your public Supabase project credentials. No fake or bypass logins are enabled."
        />

        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">
            Connect your Supabase project to activate sign-in
          </h2>
          <ol className="mt-3 list-inside list-decimal space-y-2 text-sm text-ink-secondary">
            <li>
              Apply Migrations <span className="font-mono text-xs text-ink">0001</span>–<span className="font-mono text-xs text-ink">0006</span> in your Supabase SQL Editor and run the isolation test scripts.
            </li>
            <li>
              Configure <span className="font-mono text-xs text-ink">VITE_SUPABASE_URL</span> and <span className="font-mono text-xs text-ink">VITE_SUPABASE_ANON_KEY</span> in your environment (never add <span className="font-mono text-xs text-ink">SUPABASE_SERVICE_ROLE_KEY</span> to client variables).
            </li>
            <li>
              Create your first staff user in Supabase Auth, add their matching <span className="font-mono text-xs text-ink">profiles</span>, <span className="font-mono text-xs text-ink">school_memberships</span>, and <span className="font-mono text-xs text-ink">membership_roles</span> rows, then reload.
            </li>
          </ol>

          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover"
            >
              Preview Sign-In Page
            </Link>
            <Link
              to="/roadmap"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              View Development Roadmap
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
        Checking session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (profile && !profile.is_active) {
    return (
      <div className="space-y-6">
        <PageHeader
          kicker="Access Restricted"
          title="Account deactivated"
          description="Your staff profile is currently inactive. Contact your school administrator if you believe this is an error."
        />
        <Link
          to="/login"
          className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
        >
          Back to Sign In
        </Link>
      </div>
    );
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div className="space-y-6">
        <PageHeader
          kicker="Role Permission Check"
          title="Access restricted"
          description={`Your active school role does not include the "${requiredPermission}" permission required for this view.`}
        />
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover"
        >
          Return to Overview
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
