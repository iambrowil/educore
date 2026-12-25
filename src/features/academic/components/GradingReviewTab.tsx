import { useMemo, useState } from 'react';
import type {
  AcademicPeriodRecord,
  ClassOfferingRecord,
  ComputedResultSummary,
  LearningAreaRecord,
  SectionRecord,
  StudentRecord,
  TeacherSummaryRecord,
} from '../academicTypes';

interface GradingReviewTabProps {
  results: ComputedResultSummary[];
  offerings: ClassOfferingRecord[];
  sections: SectionRecord[];
  learningAreas: LearningAreaRecord[];
  academicPeriods: AcademicPeriodRecord[];
  students: StudentRecord[];
  teachers: TeacherSummaryRecord[];
  isLoading: boolean;
  loadError: string | null;
}

export function GradingReviewTab({
  results,
  offerings,
  sections,
  learningAreas,
  academicPeriods,
  students,
  teachers,
  isLoading,
  loadError,
}: GradingReviewTabProps) {
  const [activeOfferingId, setActiveOfferingId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const selectedOfferingId = activeOfferingId || offerings[0]?.id || '';
  const selectedOffering = offerings.find((offering) => offering.id === selectedOfferingId) ?? null;
  const selectedSection = sections.find((section) => section.id === selectedOffering?.section_id);
  const selectedSubject = learningAreas.find((area) => area.id === selectedOffering?.learning_area_id);
  const selectedTeacher = teachers.find((teacher) => teacher.id === selectedOffering?.primary_teacher_id);
  const selectedPeriod = academicPeriods.find((period) => period.id === selectedOffering?.academic_period_id);

  const offeringResults = useMemo(() => results
    .filter((result) => result.class_offering_id === selectedOfferingId)
    .filter((result) => statusFilter === 'all' || result.result_status === statusFilter)
    .filter((result) => {
      const student = students.find((item) => item.id === result.student_id);
      const haystack = `${student?.student_number ?? ''} ${student?.first_name ?? ''} ${student?.last_name ?? ''}`.toLowerCase();
      return !query.trim() || haystack.includes(query.trim().toLowerCase());
    }), [results, selectedOfferingId, statusFilter, query, students]);
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(offeringResults.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleResults = offeringResults.slice((safePage - 1) * pageSize, safePage * pageSize);

  const countByStatus = (status: string) => results.filter((result) => result.result_status === status).length;

  const formatDate = (value: string | null) => value
    ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(new Date(value))
    : '—';

  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs text-ink-muted">Draft results</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{countByStatus('draft')}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs text-ink-muted">Finalized results</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{countByStatus('finalized')}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs text-ink-muted">Revised results</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{countByStatus('revised')}</p>
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Class record tabs</h2>
          <p className="mt-1 text-xs text-ink-muted">Each tab is a distinct section + subject + academic period. The same subject in two sections has separate grade records.</p>
        </div>
        {offerings.length === 0 ? (
          <p className="rounded-lg border border-line bg-surface px-5 py-6 text-sm text-ink-secondary">Create class offerings before grade records can appear here.</p>
        ) : (
          <div role="tablist" aria-label="Class records by section and subject" className="flex gap-1 overflow-x-auto border-b border-line">
            {offerings.map((offering) => {
              const active = offering.id === selectedOfferingId;
              const section = sections.find((item) => item.id === offering.section_id);
              const subject = learningAreas.find((item) => item.id === offering.learning_area_id);
              return (
                <button key={offering.id} type="button" role="tab" aria-selected={active} onClick={() => { setActiveOfferingId(offering.id); setPage(1); }} className={`min-h-[48px] shrink-0 border-b-2 px-3 text-left text-xs transition-colors ${active ? 'border-navy text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}>
                  <span className="block font-semibold">{section?.name ?? 'Section'}</span>
                  <span className="block">{subject?.title ?? 'Subject'}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="space-y-3 border-b border-line p-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">{selectedSection?.name ?? 'Select a class'} · {selectedSubject?.title ?? 'No subject selected'}</h2>
            <p className="mt-1 text-xs text-ink-muted">{selectedPeriod?.label ?? 'No academic period'}{selectedTeacher ? ` · ${selectedTeacher.display_name || selectedTeacher.employee_number || 'Assigned teacher'}` : ' · Teacher unassigned'}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
            <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search learner name or student number…" className="min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none" />
            <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }} className="min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none">
              <option value="all">All result states</option>
              <option value="draft">Draft</option>
              <option value="finalized">Finalized</option>
              <option value="revised">Revised</option>
            </select>
          </div>
        </div>

        {loadError && <p role="alert" className="border-b border-line px-5 py-3 text-xs text-blocked">{loadError}</p>}
        {isLoading ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">Loading school grading results…</p>
        ) : offeringResults.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">No results match this class and filter. Draft or finalized records will appear here when teachers save grades.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Student No.</th>
                  <th className="px-5 py-3">Learner</th>
                  <th className="px-5 py-3">Result</th>
                  <th className="px-5 py-3">Grade / Descriptor</th>
                  <th className="px-5 py-3">Last updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleResults.map((result) => {
                  const student = students.find((item) => item.id === result.student_id);
                  return (
                    <tr key={result.id}>
                      <td className="px-5 py-3 font-mono text-xs text-ink-secondary">{student?.student_number ?? '—'}</td>
                      <td className="px-5 py-3 font-medium text-ink">{student ? `${student.last_name}, ${student.first_name}` : 'Student record unavailable'}</td>
                      <td className="px-5 py-3"><span className="rounded-full border border-line px-2.5 py-1 text-[11px] capitalize text-ink-secondary">{result.result_status}</span></td>
                      <td className="px-5 py-3 tabular-nums text-ink-secondary">{result.final_numeric_grade ?? result.final_descriptor ?? 'Not computed'}</td>
                      <td className="px-5 py-3 text-xs text-ink-muted">{formatDate(result.updated_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {offeringResults.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
            <p className="text-xs text-ink-muted">Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, offeringResults.length)} of {offeringResults.length} learners</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={safePage <= 1} className="min-h-[36px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink disabled:opacity-40">Previous</button>
              <span className="text-xs tabular-nums text-ink-muted">Page {safePage} of {pageCount}</span>
              <button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={safePage >= pageCount} className="min-h-[36px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
