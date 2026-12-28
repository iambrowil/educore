import { Fragment, useState, type FormEvent } from 'react';
import {
  classOfferingSchema,
  extractFieldErrors,
  sectionSchema,
} from '../academicSchemas';
import { createClassOffering, createSection, updateSection } from '../academicService';
import type {
  AcademicPeriodRecord,
  ClassOfferingRecord,
  GradeLevelRecord,
  LearningAreaRecord,
  SchoolYearRecord,
  SectionRecord,
  SectionEnrollmentRecord,
  TeacherSummaryRecord,
} from '../academicTypes';

interface SectionsTabProps {
  schoolId: string | null;
  canManage: boolean;
  isLive: boolean;
  schoolYears: SchoolYearRecord[];
  academicPeriods: AcademicPeriodRecord[];
  gradeLevels: GradeLevelRecord[];
  learningAreas: LearningAreaRecord[];
  teachers: TeacherSummaryRecord[];
  sections: SectionRecord[];
  offerings: ClassOfferingRecord[];
  sectionEnrollments: SectionEnrollmentRecord[];
  onRefresh: () => Promise<void>;
}

export function SectionsTab({
  schoolId,
  canManage,
  isLive,
  schoolYears,
  academicPeriods,
  gradeLevels,
  learningAreas,
  teachers,
  sections,
  offerings,
  sectionEnrollments,
  onRefresh,
}: SectionsTabProps) {
  const [syId, setSyId] = useState('');
  const [glId, setGlId] = useState('');
  const [secName, setSecName] = useState('');
  const [adviserId, setAdviserId] = useState('');
  const [capacity, setCapacity] = useState('');
  const [secErrors, setSecErrors] = useState<Record<string, string>>({});
  const [secNotice, setSecNotice] = useState<string | null>(null);

  const [periodId, setPeriodId] = useState('');
  const [offSectionId, setOffSectionId] = useState('');
  const [offSubjectId, setOffSubjectId] = useState('');
  const [offTeacherId, setOffTeacherId] = useState('');
  const [offErrors, setOffErrors] = useState<Record<string, string>>({});
  const [offNotice, setOffNotice] = useState<string | null>(null);
  const [sectionSearch, setSectionSearch] = useState('');
  const [sectionYearFilter, setSectionYearFilter] = useState('all');
  const [capacityFilter, setCapacityFilter] = useState('all');
  const [sectionStatusFilter, setSectionStatusFilter] = useState('all');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editCapacity, setEditCapacity] = useState('');
  const [editAdviserId, setEditAdviserId] = useState('');
  const [editSectionError, setEditSectionError] = useState('');
  const [editSectionNotice, setEditSectionNotice] = useState('');
  const [savingSection, setSavingSection] = useState(false);

  const activeSyId = syId || schoolYears[0]?.id || '';
  const activeGlId = glId || gradeLevels[0]?.id || '';
  const activePeriodId = periodId || academicPeriods[0]?.id || '';
  const activeOffSecId = offSectionId || sections[0]?.id || '';
  const activeOffSubId = offSubjectId || learningAreas[0]?.id || '';

  const handleAddSection = async (event: FormEvent) => {
    event.preventDefault();
    setSecErrors({});
    setSecNotice(null);

    const parsed = sectionSchema.safeParse({
      school_year_id: activeSyId || '00000000-0000-4000-8000-000000000001',
      grade_level_id: activeGlId || '00000000-0000-4000-8000-000000000002',
      name: secName,
      adviser_teacher_id: adviserId,
      capacity,
    });
    if (!parsed.success) {
      setSecErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setSecNotice('Section validated. Connect Supabase to save sections.');
      return;
    }

    const res = await createSection(schoolId, {
      school_year_id: parsed.data.school_year_id,
      grade_level_id: parsed.data.grade_level_id,
      name: parsed.data.name,
      adviser_teacher_id: parsed.data.adviser_teacher_id || null,
      capacity: typeof parsed.data.capacity === 'number' ? parsed.data.capacity : null,
    });

    if (!res.ok) {
      setSecErrors({ form: res.error ?? 'Could not save section.' });
      return;
    }

    setSecName('');
    setCapacity('');
    setSecNotice('Section saved.');
    await onRefresh();
  };

  const beginSectionEdit = (section: SectionRecord) => {
    setEditingSectionId(section.id);
    setEditName(section.name);
    setEditCapacity(section.capacity == null ? '' : String(section.capacity));
    setEditAdviserId(section.adviser_teacher_id ?? '');
    setEditSectionError('');
    setEditSectionNotice('');
  };

  const handleSectionUpdate = async (event: FormEvent, section: SectionRecord, enrollmentCount: number) => {
    event.preventDefault();
    setEditSectionError('');
    setEditSectionNotice('');
    const parsed = sectionSchema.safeParse({
      school_year_id: section.school_year_id,
      grade_level_id: section.grade_level_id,
      name: editName,
      adviser_teacher_id: editAdviserId,
      capacity: editCapacity,
    });
    if (!parsed.success) {
      setEditSectionError(Object.values(extractFieldErrors(parsed.error)).join(' '));
      return;
    }
    const nextCapacity = typeof parsed.data.capacity === 'number' ? parsed.data.capacity : null;
    if (nextCapacity != null && nextCapacity < enrollmentCount) {
      setEditSectionError(`Capacity cannot be lower than the ${enrollmentCount} currently enrolled learner(s).`);
      return;
    }
    if (!isLive || !schoolId || !canManage) {
      setEditSectionError('An authorized connected school account is required to update sections.');
      return;
    }
    setSavingSection(true);
    try {
      const result = await updateSection(schoolId, section.id, {
        name: parsed.data.name,
        adviser_teacher_id: parsed.data.adviser_teacher_id || null,
        capacity: nextCapacity,
      });
      if (!result.ok) {
        setEditSectionError(result.error ?? 'Could not update section.');
        return;
      }
      setEditingSectionId(null);
      setEditSectionNotice('Section details updated.');
      await onRefresh();
    } finally {
      setSavingSection(false);
    }
  };

  const handleAddOffering = async (event: FormEvent) => {
    event.preventDefault();
    setOffErrors({});
    setOffNotice(null);

    const parsed = classOfferingSchema.safeParse({
      academic_period_id: activePeriodId || '00000000-0000-4000-8000-000000000001',
      section_id: activeOffSecId || '00000000-0000-4000-8000-000000000002',
      learning_area_id: activeOffSubId || '00000000-0000-4000-8000-000000000003',
      primary_teacher_id: offTeacherId,
    });
    if (!parsed.success) {
      setOffErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setOffNotice('Class offering validated. Connect Supabase to link periods, sections, subjects, and teachers.');
      return;
    }

    const res = await createClassOffering(schoolId, {
      academic_period_id: parsed.data.academic_period_id,
      section_id: parsed.data.section_id,
      learning_area_id: parsed.data.learning_area_id,
      primary_teacher_id: parsed.data.primary_teacher_id || null,
    });

    if (!res.ok) {
      setOffErrors({ form: res.error ?? 'Could not save class offering.' });
      return;
    }

    setOffNotice('Class offering saved.');
    await onRefresh();
  };

  const findSectionName = (id: string) => sections.find((s) => s.id === id)?.name ?? '—';
  const findPeriodLabel = (id: string) => academicPeriods.find((p) => p.id === id)?.label ?? '—';
  const findSubjectTitle = (id: string) => learningAreas.find((l) => l.id === id)?.title ?? '—';
  const findTeacherName = (id: string | null) => {
    if (!id) return 'Unassigned';
    const teacher = teachers.find((item) => item.id === id);
    return teacher?.display_name || teacher?.employee_number || 'Assigned teacher';
  };
  const findGradeLabel = (id: string) => gradeLevels.find((level) => level.id === id)?.label ?? '—';
  const findSchoolYearLabel = (id: string) => schoolYears.find((year) => year.id === id)?.label ?? '—';

  const exportSectionsCsv = () => {
    const csvCell = (value: string | number | null | undefined) => {
      const raw = String(value ?? '');
      const safe = /^[=+@]/.test(raw) || raw.startsWith('-') || raw.startsWith('\t') || raw.startsWith('\r') ? "'" + raw : raw;
      return '"' + safe.replace(/"/g, '""') + '"';
    };
    const rows = [
      ['Section', 'Grade level', 'School year', 'Class adviser', 'Active enrollment', 'Capacity', 'Available seats', 'Status'],
      ...filteredSections.map((section) => {
        const count = sectionEnrollments.filter((enrollment) => enrollment.section_id === section.id && enrollment.school_year_id === section.school_year_id && enrollment.enrollment_status === 'active').length;
        return [section.name, findGradeLabel(section.grade_level_id), findSchoolYearLabel(section.school_year_id), findTeacherName(section.adviser_teacher_id), count, section.capacity ?? 'No limit', section.capacity == null ? 'No limit' : section.capacity - count, section.status];
      }),
    ];
    const csv = rows.map((row) => row.map((value) => csvCell(value)).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'educore-section-masterlist.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const filteredSections = sections.filter((section) => {
    const enrollmentCount = sectionEnrollments.filter((enrollment) =>
      enrollment.section_id === section.id
      && enrollment.school_year_id === section.school_year_id
      && enrollment.enrollment_status === 'active',
    ).length;
    const search = sectionSearch.trim().toLowerCase();
    const searchable = [
      section.name,
      findGradeLabel(section.grade_level_id),
      findSchoolYearLabel(section.school_year_id),
      findTeacherName(section.adviser_teacher_id),
    ].join(' ').toLowerCase();
    if (search && !searchable.includes(search)) return false;
    if (sectionYearFilter !== 'all' && section.school_year_id !== sectionYearFilter) return false;
    if (sectionStatusFilter !== 'all' && section.status !== sectionStatusFilter) return false;
    if (capacityFilter === 'no-limit' && section.capacity != null) return false;
    if (capacityFilter === 'over' && !(section.capacity != null && enrollmentCount > section.capacity)) return false;
    if (capacityFilter === 'full' && !(section.capacity != null && enrollmentCount === section.capacity)) return false;
    if (capacityFilter === 'available' && !(section.capacity != null && enrollmentCount < section.capacity)) return false;
    return true;
  });


  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Create Section */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Add Section</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Section names are scoped per school year so names like “Rizal” can be reused yearly.
          </p>

          <form onSubmit={handleAddSection} noValidate className="mt-4 space-y-3.5">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="sec-sy" className="block text-xs font-medium text-ink">School year</label>
                <select
                  id="sec-sy"
                  value={activeSyId}
                  onChange={(e) => setSyId(e.target.value)}
                  disabled={!isLive || !canManage || schoolYears.length === 0}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                >
                  {schoolYears.length === 0 ? (
                    <option value="">No school years yet</option>
                  ) : (
                    schoolYears.map((sy) => (
                      <option key={sy.id} value={sy.id}>{sy.label}</option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="sec-gl" className="block text-xs font-medium text-ink">Grade level</label>
                <select
                  id="sec-gl"
                  value={activeGlId}
                  onChange={(e) => setGlId(e.target.value)}
                  disabled={!isLive || !canManage || gradeLevels.length === 0}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                >
                  {gradeLevels.length === 0 ? (
                    <option value="">No grade levels yet</option>
                  ) : (
                    gradeLevels.map((gl) => (
                      <option key={gl.id} value={gl.id}>{gl.label}</option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-[1.5fr_0.5fr]">
              <div>
                <label htmlFor="sec-name" className="block text-xs font-medium text-ink">Section name</label>
                <input
                  id="sec-name"
                  type="text"
                  value={secName}
                  onChange={(e) => setSecName(e.target.value)}
                  placeholder="Grade 7 - Rizal"
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {secErrors.name && <p className="mt-1 text-xs text-blocked">{secErrors.name}</p>}
              </div>
              <div>
                <label htmlFor="sec-cap" className="block text-xs font-medium text-ink">Capacity</label>
                <input
                  id="sec-cap"
                  type="number"
                  min={1}
                  max={200}
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  placeholder="40"
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sec-adv" className="block text-xs font-medium text-ink">Class adviser (optional)</label>
              <select
                id="sec-adv"
                value={adviserId}
                onChange={(e) => setAdviserId(e.target.value)}
                disabled={!isLive || !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.display_name || t.employee_number || 'Teacher'} {t.position_title ? `· ${t.position_title}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {secErrors.form && <p role="alert" className="text-xs text-blocked">{secErrors.form}</p>}
            {secNotice && <p role="status" className="text-xs text-verified">{secNotice}</p>}
            <button
              type="submit"
              disabled={isLive && !canManage}
              className="min-h-[44px] rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60"
            >
              {isLive ? 'Save section' : 'Validate section'}
            </button>
          </form>
        </section>

        {/* Create Class Offering */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Add Class Offering</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Connects an academic period, host section, learning area, and assigned teacher.
          </p>

          <form onSubmit={handleAddOffering} noValidate className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="off-per" className="block text-xs font-medium text-ink">Academic period</label>
              <select
                id="off-per"
                value={activePeriodId}
                onChange={(e) => setPeriodId(e.target.value)}
                disabled={!isLive || !canManage || academicPeriods.length === 0}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                {academicPeriods.length === 0 ? (
                  <option value="">No academic periods yet</option>
                ) : (
                  academicPeriods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.code})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="off-sec" className="block text-xs font-medium text-ink">Host section</label>
                <select
                  id="off-sec"
                  value={activeOffSecId}
                  onChange={(e) => setOffSectionId(e.target.value)}
                  disabled={!isLive || !canManage || sections.length === 0}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                >
                  {sections.length > 0 && <div className="flex justify-end border-b border-line px-5 py-3"><button type="button" onClick={exportSectionsCsv} disabled={filteredSections.length === 0} className="min-h-[36px] rounded-md border border-line px-3 text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50">Export filtered CSV</button></div>}
        {sections.length === 0 ? (
                    <option value="">No sections yet</option>
                  ) : (
                    sections.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="off-la" className="block text-xs font-medium text-ink">Learning area</label>
                <select
                  id="off-la"
                  value={activeOffSubId}
                  onChange={(e) => setOffSubjectId(e.target.value)}
                  disabled={!isLive || !canManage || learningAreas.length === 0}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                >
                  {learningAreas.length === 0 ? (
                    <option value="">No subjects yet</option>
                  ) : (
                    learningAreas.map((la) => (
                      <option key={la.id} value={la.id}>{la.title}</option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="off-teach" className="block text-xs font-medium text-ink">Primary teacher (optional)</label>
              <select
                id="off-teach"
                value={offTeacherId}
                onChange={(e) => setOffTeacherId(e.target.value)}
                disabled={!isLive || !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.display_name || t.employee_number || 'Teacher'} {t.position_title ? `· ${t.position_title}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {offErrors.form && <p role="alert" className="text-xs text-blocked">{offErrors.form}</p>}
            {offNotice && <p role="status" className="text-xs text-verified">{offNotice}</p>}
            <button
              type="submit"
              disabled={isLive && !canManage}
              className="min-h-[44px] rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60"
            >
              {isLive ? 'Save class offering' : 'Validate class offering'}
            </button>
          </form>
        </section>
      </div>

      {/* Section Masterlist */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">Section Masterlist ({filteredSections.length} of {sections.length})</h2>
          <p className="mt-1 text-xs text-ink-muted">Homeroom sections are school-year specific. Enrollment counts include active learners in that section and school year.</p>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs font-medium text-ink-secondary">Search sections
              <input type="search" value={sectionSearch} onChange={(event) => setSectionSearch(event.target.value)} placeholder="Section, grade, school year, adviser…" className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink" />
            </label>
            <label className="text-xs font-medium text-ink-secondary">School year
              <select value={sectionYearFilter} onChange={(event) => setSectionYearFilter(event.target.value)} className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink">
                <option value="all">All school years</option>
                {schoolYears.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-ink-secondary">Capacity status
              <select value={capacityFilter} onChange={(event) => setCapacityFilter(event.target.value)} className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink">
                <option value="all">All sections</option>
                <option value="over">Over capacity</option>
                <option value="full">At capacity</option>
                <option value="available">Has open seats</option>
                <option value="no-limit">No limit configured</option>
              </select>
            </label>
            <label className="text-xs font-medium text-ink-secondary">Section status
              <select value={sectionStatusFilter} onChange={(event) => setSectionStatusFilter(event.target.value)} className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink">
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
          {editSectionNotice && <p role="status" className="mt-3 rounded-md bg-surface-muted px-3 py-2 text-xs text-verified">{editSectionNotice}</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-md bg-surface-muted px-3 py-2">
              <p className="text-[11px] text-ink-muted">At or over capacity</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{sections.filter((section) => {
                if (section.capacity == null) return false;
                const count = sectionEnrollments.filter((enrollment) => enrollment.section_id === section.id && enrollment.school_year_id === section.school_year_id && enrollment.enrollment_status === 'active').length;
                return count >= section.capacity;
              }).length}</p>
            </div>
            <div className="rounded-md bg-surface-muted px-3 py-2">
              <p className="text-[11px] text-ink-muted">Over capacity</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{sections.filter((section) => {
                if (section.capacity == null) return false;
                const count = sectionEnrollments.filter((enrollment) => enrollment.section_id === section.id && enrollment.school_year_id === section.school_year_id && enrollment.enrollment_status === 'active').length;
                return count > section.capacity;
              }).length}</p>
            </div>
            <div className="rounded-md bg-surface-muted px-3 py-2">
              <p className="text-[11px] text-ink-muted">Capacity not configured</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{sections.filter((section) => section.capacity == null).length}</p>
            </div>
          </div>
        </div>
        {sections.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">{isLive ? 'No sections have been created yet.' : 'Connect Supabase to manage school sections.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Section</th>
                  <th className="px-5 py-3">Grade</th>
                  <th className="px-5 py-3">School year</th>
                  <th className="px-5 py-3">Class adviser</th>
                  <th className="px-5 py-3">Enrollment</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredSections.length === 0 && <tr><td colSpan={7} className="px-5 py-8 text-center text-sm text-ink-muted">No sections match these filters.</td></tr>}
                {filteredSections.map((section) => {
                  const enrollmentCount = sectionEnrollments.filter((enrollment) =>
                    enrollment.section_id === section.id
                    && enrollment.school_year_id === section.school_year_id
                    && enrollment.enrollment_status === 'active',
                  ).length;
                  return (
                    <Fragment key={section.id}>
                    <tr>
                      <td className="px-5 py-3 font-medium text-ink">{section.name}</td>
                      <td className="px-5 py-3 text-ink-secondary">{findGradeLabel(section.grade_level_id)}</td>
                      <td className="px-5 py-3 text-ink-secondary">{findSchoolYearLabel(section.school_year_id)}</td>
                      <td className="px-5 py-3 text-ink-secondary">{findTeacherName(section.adviser_teacher_id)}</td>
                      <td className="px-5 py-3 tabular-nums text-ink-secondary">
                        {section.capacity == null ? `${enrollmentCount} · No limit` : `${enrollmentCount} / ${section.capacity}`}
                        {section.capacity != null && enrollmentCount > section.capacity && <span className="mt-1 block text-xs font-medium text-blocked">{enrollmentCount - section.capacity} above capacity</span>}
                        {section.capacity != null && enrollmentCount === section.capacity && <span className="mt-1 block text-xs font-medium text-ink-muted">At capacity</span>}
                        {section.capacity != null && enrollmentCount < section.capacity && <span className="mt-1 block text-xs text-ink-muted">{section.capacity - enrollmentCount} place(s) remaining</span>}
                      </td>
                      <td className="px-5 py-3 text-xs capitalize text-ink-muted">{section.status}</td>
                      <td className="px-5 py-3">
                        {canManage && isLive && section.status === 'active' && (
                          <button type="button" onClick={() => editingSectionId === section.id ? setEditingSectionId(null) : beginSectionEdit(section)} className="min-h-[36px] rounded-md border border-line px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                            {editingSectionId === section.id ? 'Cancel' : 'Edit'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {editingSectionId === section.id && (
                      <tr className="bg-surface-muted/40">
                        <td colSpan={7} className="px-5 py-4">
                          <form onSubmit={(event) => void handleSectionUpdate(event, section, enrollmentCount)} className="grid gap-3 md:grid-cols-[1.2fr_0.8fr_1.2fr_auto] md:items-end">
                            <label className="text-xs font-medium text-ink-secondary">Section name
                              <input required maxLength={80} value={editName} onChange={(event) => setEditName(event.target.value)} disabled={savingSection} className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink" />
                            </label>
                            <label className="text-xs font-medium text-ink-secondary">Capacity
                              <input type="number" min={enrollmentCount || 1} max={200} value={editCapacity} onChange={(event) => setEditCapacity(event.target.value)} placeholder="No limit" disabled={savingSection} className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink" />
                            </label>
                            <label className="text-xs font-medium text-ink-secondary">Class adviser
                              <select value={editAdviserId} onChange={(event) => setEditAdviserId(event.target.value)} disabled={savingSection} className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink">
                                <option value="">Unassigned</option>
                                {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.display_name || teacher.employee_number || 'Teacher'}</option>)}
                              </select>
                            </label>
                            <button type="submit" disabled={savingSection || !canManage} className="min-h-[40px] rounded-md bg-navy px-4 text-xs font-medium text-white disabled:opacity-50">{savingSection ? 'Saving…' : 'Save changes'}</button>
                            {(editSectionError || editSectionNotice) && <p role={editSectionError ? 'alert' : 'status'} className={`text-xs md:col-span-4 ${editSectionError ? 'text-blocked' : 'text-verified'}`}>{editSectionError || editSectionNotice}</p>}
                          </form>
                          <p className="mt-2 text-[11px] text-ink-muted">School year and grade level are fixed here to preserve enrollment and academic history. To change a learner’s section, use the section transfer workflow.</p>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Live Offerings Table */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">Class Offerings ({offerings.length})</h2>
        </div>
        {offerings.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">
            {isLive ? 'No class offerings added yet.' : 'Connect Supabase to manage live sections and offerings.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Period</th>
                  <th className="px-5 py-3">Host Section</th>
                  <th className="px-5 py-3">Learning Area</th>
                  <th className="px-5 py-3">Primary Teacher</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {offerings.map((off) => (
                  <tr key={off.id}>
                    <td className="px-5 py-3 text-ink-secondary">{findPeriodLabel(off.academic_period_id)}</td>
                    <td className="px-5 py-3 font-medium text-ink">{findSectionName(off.section_id)}</td>
                    <td className="px-5 py-3 text-ink-secondary">{findSubjectTitle(off.learning_area_id)}</td>
                    <td className="px-5 py-3 text-ink-secondary">{findTeacherName(off.primary_teacher_id)}</td>
                    <td className="px-5 py-3 text-xs text-ink-muted capitalize">{off.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
