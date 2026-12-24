import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { fetchStudentProgressionDecisions, recordStudentProgression, recordStudentProgressionBatch, type StudentProgressionBatchItem, type StudentProgressionDecisionSummary } from '../academicService';
import type { SchoolYearRecord, SectionRecord, SectionEnrollmentRecord, StudentRecord, GradeLevelRecord } from '../academicTypes';

interface ProgressionTabProps {
  schoolId: string | null;
  canManage: boolean;
  isLive: boolean;
  schoolYears: SchoolYearRecord[];
  sections: SectionRecord[];
  gradeLevels: GradeLevelRecord[];
  students: StudentRecord[];
  sectionEnrollments: SectionEnrollmentRecord[];
  onRefresh: () => Promise<void>;
}

type Decision = 'promoted' | 'retained' | 'graduated' | 'transferred_out';

const decisionLabel: Record<Decision, string> = {
  promoted: 'Promoted',
  retained: 'Retained',
  graduated: 'Graduated',
  transferred_out: 'Transferred out',
};

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function ProgressionTab({ schoolId, canManage, isLive, schoolYears, sections, gradeLevels, students, sectionEnrollments, onRefresh }: ProgressionTabProps) {
  const [sourceYearId, setSourceYearId] = useState('');
  const [targetYearId, setTargetYearId] = useState('');
  const [enrollmentId, setEnrollmentId] = useState('');
  const [decision, setDecision] = useState<Decision>('promoted');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [decisions, setDecisions] = useState<StudentProgressionDecisionSummary[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [bulkSelected, setBulkSelected] = useState<string[]>([]);
  const [bulkTargets, setBulkTargets] = useState<Record<string, string>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkNotice, setBulkNotice] = useState('');
  const [bulkReviewOpen, setBulkReviewOpen] = useState(false);
  const [bulkDecision, setBulkDecision] = useState<Decision>('promoted');
  const [bulkReason, setBulkReason] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!schoolId || !isLive) { setDecisions([]); return; }
    setHistoryLoading(true);
    setHistoryError('');
    void fetchStudentProgressionDecisions(schoolId).then((result) => {
      if (cancelled) return;
      if (result.ok) setDecisions(result.data ?? []);
      else setHistoryError(result.error ?? 'Could not load progression history.');
      setHistoryLoading(false);
    });
    return () => { cancelled = true; };
  }, [schoolId, isLive]);

  const sourceYear = schoolYears.find((year) => year.id === sourceYearId);
  const targetYear = schoolYears.find((year) => year.id === targetYearId);
  const eligibleTargetYears = useMemo(() => schoolYears.filter((year) => !sourceYear || year.start_date > sourceYear.start_date), [schoolYears, sourceYear]);
  const processedEnrollmentIds = useMemo(() => new Set(decisions.filter((item) => item.source_school_year_id === sourceYearId).map((item) => item.source_section_enrollment_id)), [decisions, sourceYearId]);
  const sourceEnrollments = useMemo(() => sectionEnrollments.filter((enrollment) =>
    enrollment.school_year_id === sourceYearId
    && ['active', 'completed'].includes(enrollment.enrollment_status)
    && !processedEnrollmentIds.has(enrollment.id)
    && students.some((student) => student.id === enrollment.student_id && student.status === 'active')
  ), [sectionEnrollments, sourceYearId, processedEnrollmentIds, students]);
  const selectedEnrollment = sourceEnrollments.find((item) => item.id === enrollmentId);
  const selectedStudent = students.find((student) => student.id === selectedEnrollment?.student_id);
  const targetSections = useMemo(() => sections.filter((section) => section.school_year_id === targetYearId && section.status === 'active'), [sections, targetYearId]);
  const chosenSection = targetSections.find((section) => section.id === targetSectionId);
  const selectedGrade = chosenSection ? gradeLevels.find((grade) => grade.id === chosenSection.grade_level_id) : null;
  const sourceSection = selectedEnrollment ? sections.find((section) => section.id === selectedEnrollment.section_id) : null;
  const sourceGrade = sourceSection ? gradeLevels.find((grade) => grade.id === sourceSection.grade_level_id) : null;
  const targetSectionOccupancy = chosenSection ? sectionEnrollments.filter((item) => item.section_id === chosenSection.id && item.enrollment_status === 'active').length : 0;
  const gradeRuleError = chosenSection && sourceGrade && selectedGrade
    ? decision === 'promoted' && selectedGrade.sort_order <= sourceGrade.sort_order
      ? 'Promotion requires a target grade with a higher sort order than the source grade.'
      : decision === 'retained' && selectedGrade.sort_order !== sourceGrade.sort_order
        ? 'Retention requires a target section at the same grade level.'
        : ''
    : '';
  const capacityWarning = chosenSection?.capacity != null && targetSectionOccupancy >= chosenSection.capacity
    ? 'This section appears full. The database will make the final capacity check when you save.'
    : '';

  const sourceHistory = decisions.filter((item) => item.source_school_year_id === sourceYearId);
  const reportHistory = sourceHistory.filter((item) => item.target_school_year_id === targetYearId);
  const needsTargetSection = bulkDecision === 'promoted' || bulkDecision === 'retained';
  const bulkEligible = sourceEnrollments.filter((item) => {
    if (!needsTargetSection) return true;
    const source = sections.find((section) => section.id === item.section_id);
    const sourceGrade = source ? gradeLevels.find((grade) => grade.id === source.grade_level_id) : null;
    return Boolean(sourceGrade && targetSections.some((section) => {
      const grade = gradeLevels.find((candidate) => candidate.id === section.grade_level_id);
      return Boolean(grade && (bulkDecision === 'promoted'
        ? grade.sort_order > sourceGrade.sort_order
        : grade.sort_order === sourceGrade.sort_order));
    }));
  });
  const bulkSuggestions = useMemo(() => {
    const occupancy = new Map<string, number>();
    sections.forEach((section) => occupancy.set(section.id,
      sectionEnrollments.filter((enrollment) => enrollment.section_id === section.id && enrollment.enrollment_status === 'active').length));
    const suggestions: Record<string, string> = {};
    for (const row of bulkEligible.filter((row) => bulkSelected.includes(row.id))) {
      const source = sections.find((section) => section.id === row.section_id);
      const sourceGrade = source ? gradeLevels.find((grade) => grade.id === source.grade_level_id) : null;
      const options = targetSections.filter((section) => {
        const grade = gradeLevels.find((candidate) => candidate.id === section.grade_level_id);
        return Boolean(sourceGrade && grade && (bulkDecision === 'promoted'
          ? grade.sort_order > sourceGrade.sort_order
          : grade.sort_order === sourceGrade.sort_order));
      });
      const explicit = bulkTargets[row.id];
      const chosen = explicit && options.some((section) => section.id === explicit)
        ? options.find((section) => section.id === explicit)
        : options.filter((section) => section.capacity == null || (occupancy.get(section.id) ?? 0) < section.capacity)
            .sort((a, b) => (occupancy.get(a.id) ?? 0) - (occupancy.get(b.id) ?? 0) || a.name.localeCompare(b.name))[0];
      if (chosen) {
        suggestions[row.id] = chosen.id;
        occupancy.set(chosen.id, (occupancy.get(chosen.id) ?? 0) + 1);
      }
    }
    return suggestions;
  }, [bulkEligible, bulkSelected, bulkTargets, sections, sectionEnrollments, gradeLevels, targetSections, bulkDecision]);

  const bulkPreview = useMemo(() => {
    const planned = bulkSelected.map((id) => {
      const row = bulkEligible.find((entry) => entry.id === id);
      if (!row) return null;
      const source = sections.find((section) => section.id === row.section_id);
      const sourceGrade = source ? gradeLevels.find((grade) => grade.id === source.grade_level_id) : null;
      const destinationId = needsTargetSection ? (bulkTargets[id] || bulkSuggestions[id] || '') : '';
      const destination = targetSections.find((section) => section.id === destinationId);
      const destinationGrade = destination ? gradeLevels.find((grade) => grade.id === destination.grade_level_id) : null;
      return { id, row, destination, destinationGrade, sourceGrade };
    }).filter((item): item is NonNullable<typeof item> => item !== null);
    const grouped = new Map<string, { section: SectionRecord; count: number; existing: number }>();
    for (const item of planned) {
      if (!item.destination) continue;
      const existing = grouped.get(item.destination.id);
      if (existing) existing.count += 1;
      else grouped.set(item.destination.id, {
        section: item.destination,
        count: 1,
        existing: sectionEnrollments.filter((enrollment) =>
          enrollment.section_id === item.destination!.id && enrollment.enrollment_status === 'active'
        ).length,
      });
    }
    const destinations = [...grouped.values()].map((item) => ({
      ...item,
      projected: item.existing + item.count,
      overCapacity: item.section.capacity != null && item.existing + item.count > item.section.capacity,
      gradeLabel: gradeLevels.find((grade) => grade.id === item.section.grade_level_id)?.label ?? 'Grade',
    }));
    const invalidCount = planned.filter((item) =>
      (needsTargetSection && (!item.destination || !item.sourceGrade || !item.destinationGrade
        || (bulkDecision === 'promoted'
          ? item.destinationGrade.sort_order <= item.sourceGrade.sort_order
          : item.destinationGrade.sort_order !== item.sourceGrade.sort_order)))
    ).length + (bulkSelected.length - planned.length);
    return {
      planned,
      destinations,
      invalidCount,
      capacityIssues: destinations.filter((item) => item.overCapacity),
    };
  }, [bulkSelected, bulkEligible, bulkTargets, bulkSuggestions, sections, gradeLevels, targetSections, sectionEnrollments, needsTargetSection, bulkDecision]);

  const targetYearEnrollments = useMemo(() => sectionEnrollments.filter((item) =>
    item.school_year_id === targetYearId && item.enrollment_status === 'active'
  ), [sectionEnrollments, targetYearId]);
  const rolloverSections = useMemo(() => targetSections.map((section) => {
    const roster = targetYearEnrollments
      .filter((enrollment) => enrollment.section_id === section.id)
      .map((enrollment) => {
        const student = students.find((candidate) => candidate.id === enrollment.student_id);
        return {
          enrollment,
          student,
          recordStatus: student?.status === 'active' ? 'Active learner' : student ? 'Inactive learner record' : 'Student record unavailable',
        };
      })
      .sort((a, b) => (a.student?.last_name ?? '').localeCompare(b.student?.last_name ?? '')
        || (a.student?.first_name ?? '').localeCompare(b.student?.first_name ?? '')
        || a.enrollment.id.localeCompare(b.enrollment.id));
    const grade = gradeLevels.find((item) => item.id === section.grade_level_id);
    return { section, grade, roster, count: roster.length,
      full: section.capacity != null && roster.length > section.capacity,
      remaining: section.capacity == null ? null : section.capacity - roster.length };
  }).sort((a, b) => (a.grade?.sort_order ?? 0) - (b.grade?.sort_order ?? 0)
    || a.section.name.localeCompare(b.section.name)), [targetSections, targetYearEnrollments, students, gradeLevels]);
  const rolloverRecordWarnings = rolloverSections.reduce((total, item) =>
    total + item.roster.filter((entry) => entry.recordStatus !== 'Active learner').length, 0);
  const targetPlacementStudentIds = useMemo(() => new Set(targetYearEnrollments.map((item) => item.student_id)), [targetYearEnrollments]);
  const missingRolloverPlacement = reportHistory.filter((item) =>
    ['promoted', 'retained'].includes(item.decision) && !targetPlacementStudentIds.has(item.student_id)
  );
  const [rosterSectionId, setRosterSectionId] = useState('all');
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterIntegrityFilter, setRosterIntegrityFilter] = useState('all');
  const visibleRolloverSections = rolloverSections
    .filter((item) => rosterSectionId === 'all' || item.section.id === rosterSectionId)
    .map((item) => ({ ...item, roster: item.roster.filter(({ student, enrollment, recordStatus }) => {
      const query = rosterSearch.trim().toLowerCase();
      const matchesSearch = !query || [student?.student_number, student?.first_name, student?.middle_name, student?.last_name, enrollment.student_id]
        .some((value) => String(value ?? '').toLowerCase().includes(query));
      const matchesIntegrity = rosterIntegrityFilter === 'all'
        || (rosterIntegrityFilter === 'active' && recordStatus === 'Active learner')
        || (rosterIntegrityFilter === 'review' && recordStatus !== 'Active learner');
      return matchesSearch && matchesIntegrity;
    }) }));
  const exportSectionRoster = () => {
    const selected = visibleRolloverSections;
    if (!targetYear || selected.length === 0) return;
    const headers = ['School Year', 'Grade', 'Section', 'Student Number', 'Learner Name', 'Student Record ID', 'Enrollment Status', 'Record Integrity'];
    const rows = selected.flatMap(({ section, grade, roster }) => roster.map(({ enrollment, student, recordStatus }) => [
      targetYear.label, grade?.label ?? '', section.name, student?.student_number ?? '',
      student ? [student.last_name, student.first_name, student.middle_name, student.suffix].filter(Boolean).join(', ') : 'Unavailable student record',
      enrollment.student_id, enrollment.enrollment_status, recordStatus,
    ].map(csvCell).join(',')));
    const blob = new Blob([[headers.map(csvCell).join(','), ...rows].join('\\r\\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `educore-class-lists-${targetYear.code}${rosterSectionId === 'all' ? '' : '-section'}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const pendingCount = sourceEnrollments.length;
  const processedCount = sourceHistory.length;

  const readinessChecks = useMemo(() => {
    const overCapacitySections = rolloverSections.filter((item) => item.full);
    const sectionsWithoutGrade = rolloverSections.filter((item) => !item.grade);
    const sectionsWithoutCapacity = rolloverSections.filter((item) => item.section.capacity == null);
    const datesOverlap = Boolean(sourceYear && targetYear && sourceYear.end_date >= targetYear.start_date);
    return [
      {
        label: 'Source and target school years selected',
        detail: sourceYear && targetYear ? `${sourceYear.label} → ${targetYear.label}` : 'Choose both school years to assess rollover readiness.',
        status: sourceYear && targetYear ? 'ready' : 'blocked',
      },
      {
        label: 'Target-year sections configured',
        detail: targetYearId ? `${rolloverSections.length} active section(s) found.` : 'Select a target year first.',
        status: targetYearId && rolloverSections.length > 0 ? 'ready' : 'blocked',
      },
      {
        label: 'Every target section has a grade level',
        detail: sectionsWithoutGrade.length === 0 ? 'All active target sections are linked to a grade level.' : `${sectionsWithoutGrade.length} section(s) have a missing or unavailable grade level.`,
        status: targetYearId && sectionsWithoutGrade.length === 0 ? 'ready' : 'blocked',
      },
      {
        label: 'Source-year learners have decisions',
        detail: sourceYearId ? `${pendingCount} learner(s) still need a progression decision.` : 'Select a source year first.',
        status: sourceYearId && pendingCount === 0 ? 'ready' : 'blocked',
      },
      {
        label: 'Promoted and retained learners are placed',
        detail: targetYearId ? `${missingRolloverPlacement.length} recorded decision(s) have no active target-year enrollment.` : 'Select a target year first.',
        status: targetYearId && missingRolloverPlacement.length === 0 ? 'ready' : 'blocked',
      },
      {
        label: 'Target sections are within capacity',
        detail: `${overCapacitySections.length} section(s) exceed their configured capacity.`,
        status: targetYearId && overCapacitySections.length === 0 ? 'ready' : 'blocked',
      },
      {
        label: 'School-year dates do not overlap',
        detail: datesOverlap ? 'The target year starts before the source year ends.' : 'The selected school-year dates are in sequence.',
        status: sourceYear && targetYear && !datesOverlap ? 'ready' : sourceYear && targetYear ? 'blocked' : 'warning',
      },
      {
        label: 'Section capacity limits are configured',
        detail: `${sectionsWithoutCapacity.length} target section(s) have no capacity limit.`,
        status: targetYearId && sectionsWithoutCapacity.length === 0 ? 'ready' : 'warning',
      },
      {
        label: 'Progression history is available',
        detail: historyLoading ? 'Decision history is still loading.' : historyError || 'Decision history loaded.',
        status: historyLoading || historyError ? 'warning' : 'ready',
      },
    ] as const;
  }, [rolloverSections, sourceYear, targetYear, targetYearId, sourceYearId, pendingCount, missingRolloverPlacement.length, historyLoading, historyError]);
  const readinessBlockedCount = readinessChecks.filter((item) => item.status === 'blocked').length;
  const readinessWarningCount = readinessChecks.filter((item) => item.status === 'warning').length;

  const exportReadinessReport = () => {
    if (!sourceYear || !targetYear) return;
    const generatedAt = new Date().toISOString();
    const headers = ['Report Generated', 'Source School Year', 'Target School Year', 'Overall Status', 'Blockers', 'Warnings', 'Check', 'Status', 'Details'];
    const overallStatus = readinessBlockedCount > 0 ? 'Blocked' : readinessWarningCount > 0 ? 'Review warnings' : 'Checks passed';
    const rows = readinessChecks.map((check) => [
      generatedAt,
      sourceYear.label,
      targetYear.label,
      overallStatus,
      readinessBlockedCount,
      readinessWarningCount,
      check.label,
      check.status,
      check.detail,
    ].map(csvCell).join(','));
    const blob = new Blob([[headers.map(csvCell).join(','), ...rows].join('\\r\\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `educore-rollover-readiness-${sourceYear.code}-to-${targetYear.code}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setNotice('');
    if (!schoolId || !sourceYear || !targetYear || !selectedEnrollment || !canManage || !isLive) {
      setError('Choose a source year, later target year, and learner with an authorized school account.');
      return;
    }
    if (['promoted', 'retained'].includes(decision) && !chosenSection) {
      setError('Choose an active section in the target school year.');
      return;
    }
    if (gradeRuleError) { setError(gradeRuleError); return; }
    if (capacityWarning) { setError(capacityWarning); return; }
    if (decision === 'retained' && !reason.trim()) {
      setError('Add a reason for retention. This will be part of the permanent decision record.');
      return;
    }
    setBusy(true);
    try {
      const result = await recordStudentProgression(schoolId, {
        studentId: selectedEnrollment.student_id,
        sourceEnrollmentId: selectedEnrollment.id,
        targetSchoolYearId: targetYear.id,
        decision,
        targetSectionId: chosenSection?.id ?? null,
        reason: reason.trim(),
      });
      if (!result.ok) { setError(result.error ?? 'Could not record progression decision.'); return; }
      setNotice(`Decision recorded for ${selectedStudent?.last_name ?? 'student'}; source-year history was preserved.`);
      setEnrollmentId(''); setTargetSectionId(''); setReason('');
      const refreshed = await fetchStudentProgressionDecisions(schoolId);
      if (refreshed.ok) setDecisions(refreshed.data ?? []);
      await onRefresh();
    } finally { setBusy(false); }
  };

  const exportProgressionCsv = () => {
    if (reportHistory.length === 0 || !sourceYear || !targetYear) return;
    const headers = ['Student Number', 'Learner', 'Decision', 'Source School Year', 'Source Grade / Section', 'Target School Year', 'Destination Grade / Section', 'Reason', 'Decision Date'];
    const rows = reportHistory.map((item) => {
      const student = students.find((entry) => entry.id === item.student_id);
      const sourceEnrollment = sectionEnrollments.find((entry) => entry.id === item.source_section_enrollment_id);
      const sourceSection = sections.find((entry) => entry.id === sourceEnrollment?.section_id);
      const sourceGrade = gradeLevels.find((entry) => entry.id === sourceSection?.grade_level_id);
      const destination = sections.find((entry) => entry.id === item.target_section_id);
      const destinationGrade = gradeLevels.find((entry) => entry.id === destination?.grade_level_id);
      return [
        student?.student_number ?? '',
        student ? [student.first_name, student.middle_name, student.last_name, student.suffix].filter(Boolean).join(' ') : item.student_id,
        decisionLabel[item.decision],
        schoolYears.find((year) => year.id === item.source_school_year_id)?.label ?? '',
        [sourceGrade?.label, sourceSection?.name].filter(Boolean).join(' · '),
        schoolYears.find((year) => year.id === item.target_school_year_id)?.label ?? '',
        [destinationGrade?.label, destination?.name].filter(Boolean).join(' · '),
        item.decision_reason,
        new Date(item.decided_at).toISOString(),
      ].map(csvCell).join(',');
    });
    const blob = new Blob([[headers.map(csvCell).join(','), ...rows].join('\\r\\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `educore-progression-${sourceYear.code}-to-${targetYear.code}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const formatDate = (value: string) => new Date(value).toLocaleDateString();

  return <div className="space-y-6">
    <section id="year-end-controls" className="scroll-mt-6 rounded-xl border border-line bg-surface p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">School operations · Year-end processing</p>
      <h2 className="mt-1 text-xl font-semibold text-ink">Promotion & retention</h2>
      <p className="mt-2 max-w-3xl text-sm text-ink-secondary">Review unprocessed learners, record a decision, and place promoted or retained learners into a target-year section. Every decision is committed separately in a database transaction; source-year enrollment history is preserved.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-ink">Source school year
          <select value={sourceYearId} onChange={(event) => { setSourceYearId(event.target.value); setEnrollmentId(''); setTargetYearId(''); setTargetSectionId(''); setBulkSelected([]); setBulkTargets({}); setBulkError(''); setBulkNotice(''); setBulkReviewOpen(false); setNotice(''); }} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Choose completed school year</option>
            {schoolYears.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-ink">Next school year
          <select value={targetYearId} onChange={(event) => { setTargetYearId(event.target.value); setTargetSectionId(''); setBulkSelected([]); setBulkTargets({}); setBulkError(''); setBulkNotice(''); }} disabled={!sourceYear || !canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Choose a later school year</option>
            {eligibleTargetYears.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}
          </select>
        </label>
      </div>
      {sourceYearId && <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Pending review</p><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{pendingCount}</p></div>
        <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Already processed</p><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{processedCount}</p></div>
        <div className="col-span-2 rounded-lg bg-surface-muted p-3 sm:col-span-1"><p className="text-xs text-ink-muted">Source-year records</p><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{pendingCount + processedCount}</p></div>
      </div>}
      {historyLoading && <p className="mt-3 text-xs text-ink-muted">Loading decision history…</p>}
      {historyError && <p role="alert" className="mt-3 text-xs text-blocked">{historyError}</p>}
      {sourceYearId && pendingCount === 0 && !historyLoading && <p className="mt-3 text-sm text-ink-secondary">No unprocessed active learners were found for this source year. Check the year selection or review the decision history below.</p>}
    </section>

    <section id="bulk-year-end-decisions" className="scroll-mt-6 rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Batch operation</p>
          <h3 className="mt-1 text-lg font-semibold text-ink">Bulk year-end decisions</h3>
          <p className="mt-1 max-w-3xl text-sm text-ink-secondary">Process a cohort together: promotion, retention, graduation, or transfer-out. Existing student profiles and source-year records are preserved; review the full batch before committing.</p>
        </div>
        <span className="rounded-md bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink-secondary">Up to 500 learners per batch</span>
      </div>
      {!sourceYearId || !targetYearId ? <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm text-ink-secondary">Choose the source and target school years above to load the year-end roster.</p> : <>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-ink">Batch decision
            <select value={bulkDecision} onChange={(event) => { setBulkDecision(event.target.value as Decision); setBulkSelected([]); setBulkTargets({}); setBulkReviewOpen(false); setBulkError(''); setBulkNotice(''); }} disabled={!canManage || bulkBusy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
              <option value="promoted">Promote to a higher grade</option>
              <option value="retained">Retain at the same grade</option>
              <option value="graduated">Mark as graduated</option>
              <option value="transferred_out">Mark as transferred out</option>
            </select>
          </label>
          <label className="text-xs font-medium text-ink">Batch remarks {bulkDecision === 'retained' ? '(required)' : '(optional)'}
            <input value={bulkReason} onChange={(event) => { setBulkReason(event.target.value); setBulkReviewOpen(false); }} maxLength={1000} disabled={!canManage || bulkBusy} placeholder={bulkDecision === 'retained' ? 'Document the approved retention basis…' : 'Optional note for this batch…'} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-secondary">{bulkEligible.length} eligible learners · {bulkSelected.length} selected</p>
          <div className="flex gap-2">
            <button type="button" disabled={!canManage || bulkBusy || bulkEligible.length === 0} onClick={() => { setBulkSelected(bulkSelected.length === bulkEligible.length ? [] : bulkEligible.map((item) => item.id)); setBulkReviewOpen(false); }} className="min-h-[40px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink disabled:opacity-50">{bulkSelected.length === bulkEligible.length ? 'Clear selection' : 'Select all eligible'}</button>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-surface-muted text-xs text-ink-muted"><tr><th className="px-3 py-3">Select</th><th className="px-3 py-3">Learner</th><th className="px-3 py-3">Current section</th><th className="px-3 py-3">Destination section</th></tr></thead>
            <tbody className="divide-y divide-line">
              {bulkEligible.map((item) => {
                const student = students.find((entry) => entry.id === item.student_id);
                const current = sections.find((section) => section.id === item.section_id);
                const currentGrade = current ? gradeLevels.find((grade) => grade.id === current.grade_level_id) : null;
                const options = targetSections.filter((section) => {
                  const grade = gradeLevels.find((candidate) => candidate.id === section.grade_level_id);
                  return Boolean(currentGrade && grade && (bulkDecision === 'promoted'
                    ? grade.sort_order > currentGrade.sort_order
                    : grade.sort_order === currentGrade.sort_order));
                });
                const suggested = options.find((section) => {
                  const occupancy = sectionEnrollments.filter((enrollment) => enrollment.section_id === section.id && enrollment.enrollment_status === 'active').length;
                  return section.capacity == null || occupancy < section.capacity;
                });
                const destinationId = bulkTargets[item.id] ?? bulkSuggestions[item.id] ?? suggested?.id ?? '';
                return <tr key={item.id}>
                  <td className="px-3 py-3"><input aria-label={`Select ${student?.first_name ?? 'learner'} ${student?.last_name ?? ''}`} type="checkbox" checked={bulkSelected.includes(item.id)} disabled={!canManage || bulkBusy} onChange={(event) => { setBulkSelected((currentIds) => event.target.checked ? [...currentIds, item.id] : currentIds.filter((id) => id !== item.id)); setBulkReviewOpen(false); }} /></td>
                  <td className="px-3 py-3"><p className="font-medium text-ink">{student ? `${student.last_name}, ${student.first_name}` : 'Learner'}</p><p className="text-xs text-ink-muted">{student?.student_number ?? item.student_id}</p></td>
                  <td className="px-3 py-3 text-xs text-ink-secondary">{currentGrade?.label ?? 'Grade'} · {current?.name ?? 'Section'}</td>
                  <td className="px-3 py-3">{needsTargetSection ? <select aria-label={`Destination for ${student?.student_number ?? item.student_id}`} value={destinationId} onChange={(event) => { setBulkTargets((values) => ({ ...values, [item.id]: event.target.value })); setBulkReviewOpen(false); }} disabled={!canManage || bulkBusy || !bulkSelected.includes(item.id)} className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-2 text-xs"><option value="">Choose destination</option>{options.map((section) => { const grade = gradeLevels.find((candidate) => candidate.id === section.grade_level_id); const count = sectionEnrollments.filter((enrollment) => enrollment.section_id === section.id && enrollment.enrollment_status === 'active').length; const full = section.capacity != null && count >= section.capacity; return <option key={section.id} value={section.id} disabled={full}>{grade?.label ?? 'Grade'} · {section.name}{full ? ' (Full)' : ''}</option>; })}</select> : <span className="text-xs text-ink-muted">No next-year section</span>}</td>
                </tr>;
              })}
              {bulkEligible.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-ink-muted">No eligible promotion candidates found for this source and target year.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-ink-muted">{needsTargetSection ? (bulkDecision === 'promoted' ? 'Choose a higher-grade section' : 'Choose a same-grade section') + ' for each selected learner. Full sections are disabled; the database rechecks capacity.' : 'Graduation and transfer-out decisions do not create a target-year section enrollment.'}</p>
        {bulkError && <p role="alert" className="mt-3 text-sm text-blocked">{bulkError}</p>}
        {bulkNotice && <p role="status" className="mt-3 text-sm text-verified">{bulkNotice}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!isLive || !canManage || bulkBusy || bulkSelected.length === 0 || bulkSelected.length > 500 || bulkPreview.invalidCount > 0 || bulkPreview.capacityIssues.length > 0} onClick={() => { setBulkError(''); setBulkReviewOpen(true); }} className="min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">Review batch ({bulkSelected.length})</button>
          {bulkReviewOpen && <button type="button" disabled={bulkBusy} onClick={() => setBulkReviewOpen(false)} className="min-h-[44px] rounded-md border border-line-strong px-4 text-sm font-medium text-ink">Back to roster</button>}
        </div>
        {bulkReviewOpen && <div className="mt-4 rounded-lg border border-line-strong p-4" aria-live="polite">
          <h4 className="text-sm font-semibold text-ink">Final promotion review</h4>
          <p className="mt-1 text-xs text-ink-secondary">This is the last checkpoint before EduCore records the decisions. The database will commit every learner together or roll back the entire batch.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-md bg-surface-muted p-3"><p className="text-xs text-ink-muted">Learners in batch</p><p className="mt-1 text-xl font-semibold tabular-nums text-ink">{bulkPreview.planned.length}</p></div>
            <div className="rounded-md bg-surface-muted p-3"><p className="text-xs text-ink-muted">Destination sections</p><p className="mt-1 text-xl font-semibold tabular-nums text-ink">{bulkPreview.destinations.length}</p></div>
            <div className="rounded-md bg-surface-muted p-3"><p className="text-xs text-ink-muted">Validation issues</p><p className="mt-1 text-xl font-semibold tabular-nums text-ink">{bulkPreview.invalidCount + bulkPreview.capacityIssues.length}</p></div>
          </div>
          <div className="mt-3 overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead className="bg-surface-muted text-ink-muted"><tr><th className="px-3 py-2">Destination</th><th className="px-3 py-2">Selected</th><th className="px-3 py-2">Current</th><th className="px-3 py-2">Projected</th><th className="px-3 py-2">Capacity</th></tr></thead>
              <tbody className="divide-y divide-line">{bulkPreview.destinations.map((item) => <tr key={item.section.id}><td className="px-3 py-2 text-ink">{item.gradeLabel} · {item.section.name}</td><td className="px-3 py-2 tabular-nums">{item.count}</td><td className="px-3 py-2 tabular-nums">{item.existing}</td><td className="px-3 py-2 tabular-nums">{item.projected}</td><td className="px-3 py-2 tabular-nums">{item.section.capacity ?? 'No limit'}</td></tr>)}</tbody>
            </table>
          </div>
          {bulkPreview.invalidCount > 0 && <p role="alert" className="mt-3 text-sm text-blocked">{bulkPreview.invalidCount} learner(s) need a valid {bulkDecision === 'promoted' ? 'higher-grade' : 'same-grade'} destination. Assign valid sections before continuing.</p>}
          {bulkDecision === 'retained' && !bulkReason.trim() && <p role="alert" className="mt-3 text-sm text-blocked">A written reason is required for retention.</p>}
          {bulkPreview.capacityIssues.length > 0 && <p role="alert" className="mt-3 text-sm text-blocked">One or more destination sections would exceed capacity. Reassign learners before continuing.</p>}
          <p className="mt-3 text-xs text-ink-muted">The preview uses the latest records currently loaded in this page. The database performs the authoritative permission, enrollment, grade-level, and capacity checks when the batch is submitted.</p>
          <button type="button" disabled={!isLive || !canManage || bulkBusy || bulkPreview.planned.length !== bulkSelected.length || bulkPreview.invalidCount > 0 || bulkPreview.capacityIssues.length > 0} onClick={async () => {
            setBulkError(''); setBulkNotice('');
            if (!schoolId || !targetYearId) return;
            if (bulkDecision === 'retained' && !bulkReason.trim()) { setBulkError('A written reason is required for retention.'); return; }
            const items: StudentProgressionBatchItem[] = bulkPreview.planned.map((item) => ({
              student_id: item.row.student_id,
              source_enrollment_id: item.row.id,
              decision: bulkDecision,
              target_section_id: needsTargetSection ? (item.destination?.id ?? null) : null,
              reason: bulkReason.trim() || (bulkDecision === 'promoted' ? 'Bulk promotion approved by school administrator.' : ''),
            }));
            if (needsTargetSection && items.some((item) => !item.target_section_id)) { setBulkError('Every selected learner needs an available destination section.'); return; }
            setBulkBusy(true);
            try {
              const result = await recordStudentProgressionBatch(schoolId, targetYearId, items);
              if (!result.ok) { setBulkError(result.error ?? 'Bulk promotion failed. No learners were processed.'); return; }
              setBulkNotice(`Successfully recorded ${result.data?.ids.length ?? items.length} ${decisionLabel[bulkDecision].toLowerCase()} decision(s). Previous-year enrollment history was preserved.`);
              setBulkSelected([]); setBulkTargets({}); setBulkReviewOpen(false);
              const refreshed = await fetchStudentProgressionDecisions(schoolId);
              if (refreshed.ok) setDecisions(refreshed.data ?? []);
              await onRefresh();
            } finally { setBulkBusy(false); }
          }} className="mt-4 min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">{bulkBusy ? 'Processing entire batch…' : `Confirm: ${decisionLabel[bulkDecision]} ${bulkSelected.length} learners`}</button>
        </div>}
      </>}
    </section>

    <form onSubmit={submit} className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h3 className="text-base font-semibold text-ink">Process learner decision</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-medium text-ink">Learner · {pendingCount} pending
          <select required value={enrollmentId} onChange={(event) => setEnrollmentId(event.target.value)} disabled={!sourceYearId || !canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Select learner from source year</option>
            {sourceEnrollments.map((item) => {
              const student = students.find((entry) => entry.id === item.student_id);
              const section = sections.find((entry) => entry.id === item.section_id);
              return <option key={item.id} value={item.id}>{student ? `${student.last_name}, ${student.first_name} · ${student.student_number}` : 'Unknown learner'} — ${section?.name ?? 'Section'}</option>;
            })}
          </select>
        </label>
        <label className="text-xs font-medium text-ink">Decision
          <select value={decision} onChange={(event) => { setDecision(event.target.value as Decision); setTargetSectionId(''); }} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="promoted">Promoted</option>
            <option value="retained">Retained</option>
            <option value="graduated">Graduated</option>
            <option value="transferred_out">Transferred out</option>
          </select>
        </label>
        {['promoted', 'retained'].includes(decision) && <label className="text-xs font-medium text-ink sm:col-span-2">Target section · {targetYear?.label ?? 'choose target year'}
          <select required value={targetSectionId} onChange={(event) => setTargetSectionId(event.target.value)} disabled={!targetYearId || !canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Choose section in target year</option>
            {targetSections.map((section) => <option key={section.id} value={section.id}>{gradeLevels.find((grade) => grade.id === section.grade_level_id)?.label ?? 'Grade'} · {section.name}</option>)}
          </select>
        </label>}
        <label className="text-xs font-medium text-ink sm:col-span-2">Decision reason / remarks {decision === 'retained' ? '(required)' : '(optional)'}
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={3} disabled={!canManage || busy} placeholder={decision === 'retained' ? 'Document the approved basis for retention…' : 'Add supporting notes or reference…'} className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-normal" />
        </label>
      </div>
      {selectedEnrollment && <div className="mt-4 rounded-lg bg-surface-muted p-3 text-xs text-ink-secondary">
        Current placement: <strong>{sourceGrade?.label ?? 'Grade not set'} · {sourceSection?.name ?? 'Section'}</strong>
        {chosenSection && <> → New placement: <strong>{selectedGrade?.label} · {chosenSection.name}</strong></>}
        {chosenSection && <p className="mt-2">Destination occupancy: {targetSectionOccupancy}{chosenSection.capacity == null ? ' · no capacity limit configured' : ` / ${chosenSection.capacity}`}</p>}
        {gradeRuleError && <p className="mt-2 text-blocked">{gradeRuleError}</p>}
        {capacityWarning && <p className="mt-2 text-blocked">{capacityWarning}</p>}
      </div>}
      {error && <p role="alert" className="mt-3 text-sm text-blocked">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-verified">{notice}</p>}
      {!canManage && <p className="mt-3 text-xs text-ink-muted">Recording decisions requires academics.manage permission.</p>}
      <button type="submit" disabled={!isLive || !canManage || busy || !sourceYearId || !targetYearId || !enrollmentId || Boolean(gradeRuleError) || Boolean(capacityWarning)} className="mt-4 min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Recording decision…' : 'Record progression decision'}</button>
    </form>

    <section id="progression-decision-history" className="scroll-mt-6 overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div><h3 className="text-base font-semibold text-ink">Decision history</h3><p className="mt-1 text-xs text-ink-muted">Previously recorded decisions are excluded from the pending queue and cannot be submitted twice.</p></div>
        <button type="button" onClick={exportProgressionCsv} disabled={!sourceYearId || reportHistory.length === 0 || !targetYear} className="min-h-[40px] rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink disabled:opacity-50">Export year-end CSV</button>
      </div>
      {decisions.length === 0 ? <p className="px-5 py-6 text-sm text-ink-secondary">No progression decisions recorded yet.</p> : <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead><tr className="border-b border-line bg-surface-muted/60 text-xs text-ink-muted"><th className="px-5 py-3">Learner</th><th className="px-5 py-3">Source → Target placement</th><th className="px-5 py-3">Decision</th><th className="px-5 py-3">Recorded</th></tr></thead>
          <tbody className="divide-y divide-line">{decisions.map((item) => {
            const student = students.find((entry) => entry.id === item.student_id);
            const fromYear = schoolYears.find((entry) => entry.id === item.source_school_year_id);
            const toYear = schoolYears.find((entry) => entry.id === item.target_school_year_id);
            return <tr key={item.id}><td className="px-5 py-3"><p className="font-medium text-ink">{student ? `${student.last_name}, ${student.first_name}` : 'Learner record'}</p><p className="text-xs text-ink-muted">{student?.student_number ?? item.student_id}</p></td><td className="px-5 py-3 text-xs text-ink-secondary"><p>{fromYear?.label ?? 'Source year'} · {(() => { const enrollment = sectionEnrollments.find((entry) => entry.id === item.source_section_enrollment_id); const section = sections.find((entry) => entry.id === enrollment?.section_id); const grade = gradeLevels.find((entry) => entry.id === section?.grade_level_id); return [grade?.label, section?.name].filter(Boolean).join(' · ') || 'Source placement'; })()}</p><p className="mt-1">{toYear?.label ?? 'Target year'} · {(() => { const section = sections.find((entry) => entry.id === item.target_section_id); const grade = gradeLevels.find((entry) => entry.id === section?.grade_level_id); return [grade?.label, section?.name].filter(Boolean).join(' · ') || (item.decision === 'graduated' ? 'Graduated' : item.decision === 'transferred_out' ? 'Transferred out' : 'No target placement'); })()}</p></td><td className="px-5 py-3 text-xs font-medium text-ink">{decisionLabel[item.decision]}{item.decision_reason ? <p className="mt-1 max-w-xs whitespace-normal font-normal text-ink-muted">{item.decision_reason}</p> : null}</td><td className="px-5 py-3 text-xs text-ink-secondary">{formatDate(item.decided_at)}</td></tr>;
          })}</tbody>
        </table>
      </div>}
    </section>
    <section id="target-year-class-lists" className="scroll-mt-6 overflow-hidden rounded-xl border border-line bg-surface">
      <div className="border-b border-line px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Next-year readiness</p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div><h3 className="text-base font-semibold text-ink">Class-list rollover preview</h3>
            <p className="mt-1 max-w-3xl text-xs text-ink-muted">A read-only view of actual active enrollments already recorded for the selected target year. This preview does not create, move, or modify enrollments.</p></div>
          <button type="button" onClick={exportSectionRoster} disabled={!targetYearId || visibleRolloverSections.every((item) => item.roster.length === 0)} className="min-h-[40px] rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink disabled:opacity-50">Export class list CSV</button>
        </div>
      </div>
      {!targetYearId ? <p className="px-5 py-6 text-sm text-ink-secondary">Choose a next school year to preview its class lists.</p> : <>
        <div className="border-b border-line p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h4 className="text-sm font-semibold text-ink">School-year readiness checklist</h4>
              <p className="mt-1 text-xs text-ink-muted">A read-only operational check. Resolve blockers before treating the target-year roster as ready.</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-ink">{readinessBlockedCount} blocker(s) · {readinessWarningCount} warning(s)</p>
              <button type="button" onClick={exportReadinessReport} disabled={!sourceYear || !targetYear} className="min-h-[38px] rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink disabled:opacity-50">Export readiness CSV</button>
            </div>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {readinessChecks.map((check) => <li key={check.label} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <span className="flex min-w-0 flex-1 items-start gap-3">
                <span aria-label={check.status} className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${check.status === 'ready' ? 'bg-verified/10 text-verified' : check.status === 'blocked' ? 'bg-blocked/10 text-blocked' : 'bg-surface-muted text-ink-muted'}`}>{check.status === 'ready' ? '✓' : check.status === 'blocked' ? '!' : '•'}</span>
                <span className="min-w-0"><span className="block text-xs font-semibold text-ink">{check.label}</span><span className="mt-0.5 block text-xs text-ink-muted">{check.detail}</span></span>
              </span>
              {check.status !== 'ready' && <button type="button" onClick={() => {
                const targetId = check.label === 'Source-year learners have decisions'
                  ? 'bulk-year-end-decisions'
                  : check.label === 'Promoted and retained learners are placed' || check.label === 'Progression history is available'
                    ? 'progression-decision-history'
                    : check.label === 'Target sections are within capacity' || check.label === 'Section capacity limits are configured' || check.label === 'Every target section has a grade level' || check.label === 'Target-year sections configured'
                      ? 'target-year-class-lists'
                      : 'year-end-controls';
                if (check.label === 'Target sections are within capacity' && rolloverSections.some((item) => item.full)) setRosterSectionId(rolloverSections.find((item) => item.full)!.section.id);
                document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }} className="min-h-[34px] shrink-0 rounded-md border border-line-strong px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted">Review</button>}
            </li>)}
          </ul>
          <div className="mt-4 space-y-3">
            {pendingCount > 0 && <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-xs font-semibold text-ink">Learners awaiting a year-end decision ({pendingCount})</summary>
              <ul className="mt-3 divide-y divide-line">
                {sourceEnrollments.map((enrollment) => {
                  const student = students.find((item) => item.id === enrollment.student_id);
                  const section = sections.find((item) => item.id === enrollment.section_id);
                  const grade = section ? gradeLevels.find((item) => item.id === section.grade_level_id) : null;
                  return <li key={enrollment.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs">
                    <span className="font-medium text-ink">{student ? [student.last_name, student.first_name, student.middle_name, student.suffix].filter(Boolean).join(', ') : 'Learner record'}</span>
                    <span className="text-ink-muted">{student?.student_number ?? 'No student number'} · {grade?.label ?? 'Grade unavailable'} / {section?.name ?? 'Section unavailable'}</span>
                  </li>;
                })}
              </ul>
              <button type="button" onClick={() => document.getElementById('bulk-year-end-decisions')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="mt-3 min-h-[34px] rounded-md border border-line-strong px-3 py-1.5 text-xs font-medium text-ink">Open bulk decisions</button>
            </details>}
            {missingRolloverPlacement.length > 0 && <details open className="rounded-lg border border-amber-300 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-ink">Promoted / retained learners missing placement ({missingRolloverPlacement.length})</summary>
              <ul className="mt-3 divide-y divide-line">
                {missingRolloverPlacement.map((item) => {
                  const student = students.find((entry) => entry.id === item.student_id);
                  return <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs">
                    <span className="font-medium text-ink">{student ? [student.last_name, student.first_name, student.middle_name, student.suffix].filter(Boolean).join(', ') : 'Learner record'}</span>
                    <span className="text-ink-muted">{student?.student_number ?? 'No student number'} · {decisionLabel[item.decision]} · {formatDate(item.decided_at)}</span>
                  </li>;
                })}
              </ul>
              <button type="button" onClick={() => document.getElementById('progression-decision-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="mt-3 min-h-[34px] rounded-md border border-line-strong px-3 py-1.5 text-xs font-medium text-ink">Review decision history</button>
            </details>}
            {rolloverSections.some((item) => item.full || !item.grade || item.section.capacity == null) && <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-xs font-semibold text-ink">Target sections needing configuration or capacity review ({rolloverSections.filter((item) => item.full || !item.grade || item.section.capacity == null).length})</summary>
              <ul className="mt-3 divide-y divide-line">
                {rolloverSections.filter((item) => item.full || !item.grade || item.section.capacity == null).map((item) => <li key={item.section.id} className="py-2 text-xs">
                  <p className="font-medium text-ink">{item.grade?.label ?? 'Grade not assigned'} · {item.section.name}</p>
                  <p className="mt-0.5 text-ink-muted">{item.count} active learner(s){item.section.capacity == null ? ' · Capacity not configured' : ` · Capacity ${item.section.capacity}`}{item.full ? ' · OVER CAPACITY' : ''}{!item.grade ? ' · Missing grade-level link' : ''}</p>
                </li>)}
              </ul>
              <button type="button" onClick={() => document.getElementById('target-year-class-lists')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="mt-3 min-h-[34px] rounded-md border border-line-strong px-3 py-1.5 text-xs font-medium text-ink">Review target class lists</button>
            </details>}
          </div>
          {readinessBlockedCount > 0 && <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">Rollover is not ready: resolve the blocker items above. This checklist does not lock the school year or finalize records.</p>}
          {readinessBlockedCount === 0 && readinessWarningCount > 0 && <p className="mt-2 rounded-lg bg-surface-muted p-3 text-xs text-ink-secondary">No blockers detected, but review the warnings before administrative sign-off.</p>}
          {readinessBlockedCount === 0 && readinessWarningCount === 0 && <p className="mt-2 rounded-lg bg-surface-muted p-3 text-xs text-ink-secondary">All configured checks passed. This is a readiness assessment only, not a formal school-year closure.</p>}
        </div>
        <div className="grid grid-cols-2 gap-3 border-b border-line p-5 sm:grid-cols-4">
          <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Active sections</p><p className="mt-1 text-xl font-semibold tabular-nums text-ink">{rolloverSections.length}</p></div>
          <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Placed learners</p><p className="mt-1 text-xl font-semibold tabular-nums text-ink">{rolloverSections.reduce((sum, item) => sum + item.count, 0)}</p></div>
          <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Over capacity</p><p className="mt-1 text-xl font-semibold tabular-nums text-ink">{rolloverSections.filter((item) => item.full).length}</p></div>
          <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Decisions missing placement</p><p className="mt-1 text-xl font-semibold tabular-nums text-ink">{missingRolloverPlacement.length}</p></div>
          <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Enrollment records to review</p><p className="mt-1 text-xl font-semibold tabular-nums text-ink">{rolloverRecordWarnings}</p></div>
        </div>
        {rolloverRecordWarnings > 0 && <div role="alert" className="mx-5 mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          {rolloverRecordWarnings} active enrollment record(s) point to an inactive or unavailable student record. They are included in section occupancy and shown for reconciliation.
        </div>}
        {missingRolloverPlacement.length > 0 && <div role="alert" className="mx-5 mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          {missingRolloverPlacement.length} promoted or retained learner(s) have a recorded decision but no active enrollment in this target year. Review the decision history and enrollment records.
        </div>}
        <div className="grid gap-3 border-b border-line p-5 sm:grid-cols-2">
          <label className="text-xs font-medium text-ink">Filter section
            <select value={rosterSectionId} onChange={(event) => setRosterSectionId(event.target.value)} className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
              <option value="all">All sections</option>
              {rolloverSections.map((item) => <option key={item.section.id} value={item.section.id}>{item.grade?.label ?? 'Grade'} · {item.section.name}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-ink">Find learner or record ID
            <input value={rosterSearch} onChange={(event) => setRosterSearch(event.target.value)} placeholder="Search name, student number, or ID" className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal" />
          </label>
          <label className="text-xs font-medium text-ink">Record integrity
            <select value={rosterIntegrityFilter} onChange={(event) => setRosterIntegrityFilter(event.target.value)} className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
              <option value="all">All enrollment records</option>
              <option value="active">Active learner records</option>
              <option value="review">Needs reconciliation</option>
            </select>
          </label>
        </div>
        <div className="space-y-4 p-5">
          {visibleRolloverSections.length === 0 ? <p className="text-sm text-ink-secondary">No active sections are configured for this school year.</p> : visibleRolloverSections.map(({ section, grade, roster, count, remaining, full }) => <div key={section.id} className="overflow-hidden rounded-lg border border-line">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-muted/60 px-4 py-3">
              <div><p className="text-sm font-semibold text-ink">{grade?.label ?? 'Grade'} · {section.name}</p><p className="text-xs text-ink-muted">{roster.length} learner(s) shown · {count} enrolled overall</p></div>
              <p className={`text-xs font-medium ${full ? 'text-blocked' : 'text-ink-secondary'}`}>{section.capacity == null ? `${count} enrolled · no capacity set` : `${count} / ${section.capacity} seats · ${Math.max(remaining ?? 0, 0)} remaining`}</p>
            </div>
            {roster.length === 0 ? <p className="px-4 py-4 text-xs text-ink-muted">No learners match this filter.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[440px] text-left text-xs">
              <thead><tr className="border-b border-line text-ink-muted"><th className="px-4 py-2">Student number</th><th className="px-4 py-2">Learner</th><th className="px-4 py-2">Enrollment</th></tr></thead>
              <tbody className="divide-y divide-line">{roster.map(({ enrollment, student, recordStatus }) => <tr key={enrollment.id}><td className="px-4 py-2 text-ink-secondary">{student?.student_number ?? '—'}</td><td className="px-4 py-2 font-medium text-ink">{student ? [student.last_name, student.first_name, student.middle_name, student.suffix].filter(Boolean).join(', ') : 'Learner record'}</td><td className="px-4 py-2 text-ink-secondary"><span className="capitalize">{enrollment.enrollment_status}</span><span className={`ml-2 ${recordStatus === 'Active learner' ? 'text-verified' : 'font-semibold text-blocked'}`}>{recordStatus}</span></td></tr>)}</tbody>
            </table></div>}
          </div>)}
        </div>
      </>}
    </section>
    <p className="text-xs leading-relaxed text-ink-muted">This is a decision-review workflow, not an automatic promotion engine. EduCore enforces higher-grade placement for promotion, same-grade placement for retention, target-year capacity, school-year sequence, and one decision per learner per source year in the database. Bulk decisions use one database transaction: if any learner fails validation, the entire batch is rolled back. Individual decisions remain available for exceptions.</p>
  </div>;
}
