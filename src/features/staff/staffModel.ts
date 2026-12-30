export interface TeacherRow { id: string; membership_id: string; employment_status: string }
export interface MembershipRow { id: string; profile_id: string; status: string }
export interface ProfileRow { id: string; display_name: string; email: string }
export interface OfferingRow { id: string; section_id: string; learning_area_id: string; academic_period_id: string; primary_teacher_id: string | null; status: string }
export interface SectionRow { id: string; name: string; adviser_teacher_id: string | null; status: string }
export interface NamedRow { id: string; title?: string; label?: string }
export interface ActingRow { class_offering_id: string; teacher_id: string; effective_to: string | null; is_active: boolean }

export interface StaffData {
  teachers: TeacherRow[];
  memberships: MembershipRow[];
  profiles: ProfileRow[];
  offerings: OfferingRow[];
  sections: SectionRow[];
  subjects: NamedRow[];
  periods: NamedRow[];
  acting: ActingRow[];
}

export interface Teacher { teacherId: string; membershipId: string; name: string; email: string; status: string; active: boolean }
export interface Duty {
  kind: 'class' | 'advisory';
  id: string;
  title: string;
  teacherId: string | null;
  /** Who is covering it for a limited time, if anyone. */
  acting: { teacherId: string; until: string | null } | null;
  needsTeacher: boolean;
}

export function buildStaffView(data: StaffData, today: string): { teachers: Teacher[]; duties: Duty[] } {
  const teachers = data.teachers.map((teacher) => {
    const membership = data.memberships.find((m) => m.id === teacher.membership_id);
    const profile = data.profiles.find((p) => p.id === membership?.profile_id);
    return {
      teacherId: teacher.id,
      membershipId: teacher.membership_id,
      name: profile?.display_name ?? 'Unnamed account',
      email: profile?.email ?? '',
      status: membership?.status ?? 'unknown',
      active: membership?.status === 'active' && teacher.employment_status === 'active',
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const activeIds = new Set(teachers.filter((t) => t.active).map((t) => t.teacherId));
  const text = (rows: NamedRow[], id: string) => {
    const row = rows.find((r) => r.id === id);
    return row?.title ?? row?.label ?? '';
  };

  const classes: Duty[] = data.offerings.filter((o) => o.status !== 'archived').map((offering) => {
    const cover = data.acting.find((a) => a.class_offering_id === offering.id && a.is_active
      && activeIds.has(a.teacher_id) && (a.effective_to === null || a.effective_to >= today));
    const section = data.sections.find((s) => s.id === offering.section_id)?.name ?? '';
    return {
      kind: 'class',
      id: offering.id,
      title: [text(data.subjects, offering.learning_area_id), section, text(data.periods, offering.academic_period_id)].filter(Boolean).join(' · '),
      teacherId: offering.primary_teacher_id,
      acting: cover ? { teacherId: cover.teacher_id, until: cover.effective_to } : null,
      needsTeacher: !cover && !(offering.primary_teacher_id && activeIds.has(offering.primary_teacher_id)),
    };
  });

  const advisories: Duty[] = data.sections.filter((s) => s.status !== 'archived').map((section) => ({
    kind: 'advisory',
    id: section.id,
    title: `Class adviser · ${section.name}`,
    teacherId: section.adviser_teacher_id,
    acting: null,
    needsTeacher: !(section.adviser_teacher_id && activeIds.has(section.adviser_teacher_id)),
  }));

  const duties = [...classes, ...advisories].sort((a, b) =>
    Number(b.needsTeacher) - Number(a.needsTeacher) || a.title.localeCompare(b.title));
  return { teachers, duties };
}
