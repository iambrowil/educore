import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';

export function NotFoundPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Navigation · Route Not Found"
        title="Page not found"
        description="The address you opened does not match any active Phase 0 blueprint view or planned module route."
      />
      <Link
        to="/"
        className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-navy px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-hover"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Return to Overview
      </Link>
    </div>
  );
}
