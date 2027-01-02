import { PageContainer } from '../components/ui/PageContainer';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { fetchAcademicSnapshot } from '../features/academic/academicService';
import type { AcademicSnapshot } from '../features/academic/academicTypes';
import { CalendarTab } from '../features/academic/components/CalendarTab';
import { CurriculumTab } from '../features/academic/components/CurriculumTab';
import { SectionsTab } from '../features/academic/components/SectionsTab';
import { StudentsTab } from '../features/academic/components/StudentsTab';
import { EnrollmentTab } from '../features/academic/components/EnrollmentTab';
import { ProgressionTab } from '../features/academic/components/ProgressionTab';
import { TeachersTab } from '../features/academic/components/TeachersTab';

type AcademicTabId = 'calendar' | 'curriculum' | 'subjects' | 'sections' | 'enrollment' | 'progression' | 'students' | 'teachers';

const EMPTY_SNAPSHOT: AcademicSnapshot = {
  schoolYears: [],
  academicPeriods: [],
  gradeLevels: [],
  curricula: [],
  curriculumVersions: [],
  learningAreas: [],
  teachers: [],
  sections: [],
  offerings: [],
  students: [],
  sectionEnrollments: [],
  subjectEnrollments: [],
};

const TABS: Array<{ id: AcademicTabId; label: string }> = [
  { id: 'calendar', label: 'School Years & Periods' },
  { id: 'curriculum', label: 'Grades & Curricula' },
  { id: 'subjects', label: 'Subjects' },
  { id: 'sections', label: 'Sections & Offerings' },
  { id: 'enrollment', label: 'Enroll Students' },
  { id: 'progression', label: 'Promotion & Retention' },
  { id: 'students', label: 'Student Masterlist' },
  { id: 'teachers', label: 'Teachers & Assignments' },
];

export function AcademicStructurePage({ showSignOut = true }: {
  /** Off inside the production staff shell, which already offers Sign out. */
  showSignOut?: boolean;
} = {}) {
  const { isConfigured, activeMembership, hasPermission, dataError, signOut, session } = useAuth();

  const [activeTab, setActiveTab] = useState<AcademicTabId>('calendar');
  const [snapshot, setSnapshot] = useState<AcademicSnapshot>(EMPTY_SNAPSHOT);
  const requestSequence = useRef(0);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const schoolId = activeMembership?.school_id ?? null;
  const isLive = isConfigured && Boolean(activeMembership);
  const canManage = hasPermission('academics.manage');
  const canReadLrn = hasPermission('students.read_lrn');
  const canManageLrn = hasPermission('students.manage_lrn');

  const loadSnapshot = useCallback(async () => {
    const requestId = ++requestSequence.current;
    if (!isLive || !schoolId) {
      setSnapshot(EMPTY_SNAPSHOT);
      setIsLoading(false);
      setLoadError(null);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    setSnapshot(EMPTY_SNAPSHOT);
    const result = await fetchAcademicSnapshot(schoolId, canReadLrn);
    if (requestId !== requestSequence.current) return;
    setIsLoading(false);

    if (!result.ok || !result.data) {
      setLoadError(result.error ?? 'Could not load academic structure records.');
      return;
    }

    setSnapshot(result.data);
  }, [isLive, schoolId, canReadLrn]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const headerAction = isLive ? (
    <div className="flex flex-wrap items-center gap-2">
    <button
      type="button"
      onClick={() => void loadSnapshot()}
      disabled={isLoading}
      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted disabled:opacity-60"
    >
      <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
      <span>{isLoading ? 'Refreshing…' : 'Refresh'}</span>
    </button>
    {showSignOut && (
      <button type="button" onClick={() => void signOut()} className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted">Sign out</button>
    )}
    </div>
  ) : isConfigured ? (
    <Link
      to="/login"
      className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover"
    >
      Staff Sign In
    </Link>
  ) : undefined;

  return (
    <PageContainer spacing="loose">
      <PageHeader
        kicker="Academic Workspace · Phase 2"
        title="Academic Structure"
        description={
          isLive && activeMembership
            ? `Manage configurable calendars, curricula, sections, class offerings, and enrollments for ${activeMembership.school.name}.`
            : 'Configure school years, flexible academic periods, grade levels, curricula, sections, and learner enrollments with school-scoped RLS isolation.'
        }
        action={headerAction}
      />

      {!isLive && (
        <section
          aria-label="Database connection status"
          className="rounded-lg border border-line bg-surface px-5 py-4 text-sm leading-relaxed text-ink-secondary"
        >
          <p className="font-medium text-ink">
            {!isConfigured
              ? 'Preview mode — Supabase is not connected yet'
              : 'Sign in with an active school membership to load live records'}
          </p>
          <p className="mt-1">
            {!isConfigured
              ? 'No fake school or student records are shown. Forms below run real client-side Zod validation only and do not save data until Migrations 0001–0006 are applied and VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are configured.'
              : dataError ||
                'Your account must have an active school membership before school-scoped academic records can be queried or modified.'}
          </p>
        </section>
      )}

      {isLive && !canManage && (
        <section className="rounded-lg border border-line bg-surface px-5 py-3.5 text-sm text-ink-secondary">
          Read-only view for your current role. Creating or updating academic records requires the{' '}
          <span className="font-mono text-xs text-ink">academics.manage</span> permission (enforced by PostgreSQL RLS).
        </section>
      )}

      {isLive && loadError && (
        <div
          role="alert"
          className="rounded-lg border border-line bg-surface px-5 py-4 text-sm font-medium text-blocked"
        >
          {loadError}
        </div>
      )}

      {isLive && (
        <dl className="grid grid-cols-2 gap-6 border-b border-line pb-6 sm:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-ink-muted">School Years</dt>
            <dd className="mt-1 font-display text-2xl font-semibold text-ink tabular-nums">
              {snapshot.schoolYears.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-muted">Academic Periods</dt>
            <dd className="mt-1 font-display text-2xl font-semibold text-ink tabular-nums">
              {snapshot.academicPeriods.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-muted">Sections</dt>
            <dd className="mt-1 font-display text-2xl font-semibold text-ink tabular-nums">
              {snapshot.sections.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-muted">Students</dt>
            <dd className="mt-1 font-display text-2xl font-semibold text-ink tabular-nums">
              {snapshot.students.length}
            </dd>
          </div>
        </dl>
      )}

      {/* Segmented Tab Bar */}
      <div className="overflow-x-auto border-b border-line">
        <div
          role="tablist"
          aria-label="Academic structure sections"
          className="flex min-w-max gap-1"
        >
          {TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`panel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => {
                  const currentIndex = TABS.findIndex((item) => item.id === tab.id);
                  let nextIndex = currentIndex;
                  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TABS.length;
                  else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
                  else if (event.key === 'Home') nextIndex = 0;
                  else if (event.key === 'End') nextIndex = TABS.length - 1;
                  else return;
                  event.preventDefault();
                  const nextTab = TABS[nextIndex];
                  setActiveTab(nextTab.id);
                  requestAnimationFrame(() => document.getElementById(`tab-${nextTab.id}`)?.focus());
                }}
                className={`min-h-[44px] whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                  isSelected
                    ? 'border-navy text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Panel */}
      <div
        id={`panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
      >
        {activeTab === 'calendar' && (
          <CalendarTab
            schoolId={schoolId}
            canManage={canManage}
            isLive={isLive}
            schoolYears={snapshot.schoolYears}
            academicPeriods={snapshot.academicPeriods}
            onRefresh={loadSnapshot}
          />
        )}

        {(activeTab === 'curriculum' || activeTab === 'subjects') && (
          <CurriculumTab
            view={activeTab === 'subjects' ? 'subjects' : 'catalog'}
            schoolId={schoolId}
            canManage={canManage}
            isLive={isLive}
            gradeLevels={snapshot.gradeLevels}
            curricula={snapshot.curricula}
            curriculumVersions={snapshot.curriculumVersions}
            learningAreas={snapshot.learningAreas}
            onRefresh={loadSnapshot}
          />
        )}

        {activeTab === 'sections' && (
          <SectionsTab
            schoolId={schoolId}
            canManage={canManage}
            isLive={isLive}
            schoolYears={snapshot.schoolYears}
            academicPeriods={snapshot.academicPeriods}
            gradeLevels={snapshot.gradeLevels}
            learningAreas={snapshot.learningAreas}
            teachers={snapshot.teachers}
            sections={snapshot.sections}
            schoolYears={snapshot.schoolYears}
            gradeLevels={snapshot.gradeLevels}
            schoolYears={snapshot.schoolYears}
            gradeLevels={snapshot.gradeLevels}
            schoolYears={snapshot.schoolYears}
            gradeLevels={snapshot.gradeLevels}
            offerings={snapshot.offerings}
            sectionEnrollments={snapshot.sectionEnrollments}
            onRefresh={loadSnapshot}
          />
        )}


        {activeTab === 'teachers' && (
          <TeachersTab
            schoolId={schoolId}
            accessToken={session?.access_token ?? null}
            canInviteTeachers={hasPermission('memberships.manage')}
            onRefresh={loadSnapshot}
            teachers={snapshot.teachers}
            sections={snapshot.sections}
            offerings={snapshot.offerings}
            learningAreas={snapshot.learningAreas}
            academicPeriods={snapshot.academicPeriods}
          />
        )}

        {activeTab === 'enrollment' && (
          <EnrollmentTab
            schoolId={schoolId}
            canManage={canManage}
            canManageLrn={canManageLrn}
            isLive={isLive}
            students={snapshot.students}
            sections={snapshot.sections}
            schoolYears={snapshot.schoolYears}
            sectionEnrollments={snapshot.sectionEnrollments}
            onRefresh={loadSnapshot}
          />
        )}

        {activeTab === 'progression' && (
          <ProgressionTab
            schoolId={schoolId}
            canManage={canManage}
            isLive={isLive}
            schoolYears={snapshot.schoolYears}
            sections={snapshot.sections}
            gradeLevels={snapshot.gradeLevels}
            students={snapshot.students}
            sectionEnrollments={snapshot.sectionEnrollments}
            onRefresh={loadSnapshot}
          />
        )}

        {activeTab === 'students' && (
          <StudentsTab
            schoolId={schoolId}
            accessToken={session?.access_token ?? null}
            canManage={canManage}
            canReadLrn={canReadLrn}
            canManageLrn={canManageLrn}
            isLive={isLive}
            students={snapshot.students}
            offerings={snapshot.offerings}
            sections={snapshot.sections}
            schoolYears={snapshot.schoolYears}
            gradeLevels={snapshot.gradeLevels}
            academicPeriods={snapshot.academicPeriods}
            learningAreas={snapshot.learningAreas}
            subjectEnrollments={snapshot.subjectEnrollments}
            sectionEnrollments={snapshot.sectionEnrollments}
            onRefresh={loadSnapshot}
          />
        )}
      </div>
    </PageContainer>
  );
}
