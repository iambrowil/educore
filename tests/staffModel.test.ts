import { describe, expect, it } from 'vitest';
import { buildStaffView, type StaffData } from '../src/features/staff/staffModel';

const data = (overrides: Partial<StaffData> = {}): StaffData => ({
  teachers: [
    { id: 't1', membership_id: 'm1', employment_status: 'separated' },
    { id: 't2', membership_id: 'm2', employment_status: 'active' },
  ],
  memberships: [{ id: 'm1', profile_id: 'p1', status: 'suspended' }, { id: 'm2', profile_id: 'p2', status: 'active' }],
  profiles: [{ id: 'p1', display_name: 'Synthetic One', email: 'one@example.invalid' }, { id: 'p2', display_name: 'Synthetic Two', email: 'two@example.invalid' }],
  offerings: [{ id: 'o1', section_id: 's1', learning_area_id: 'l1', academic_period_id: 'a1', primary_teacher_id: 't1', status: 'active' }],
  sections: [{ id: 's1', name: 'Sampaguita', adviser_teacher_id: 't2', status: 'active' }],
  subjects: [{ id: 'l1', title: 'Science' }],
  periods: [{ id: 'a1', label: 'Term 1' }],
  acting: [],
  ...overrides,
});
const cover = (effective_to: string) => ({ class_offering_id: 'o1', teacher_id: 't2', effective_to, is_active: true });

describe('buildStaffView', () => {
  it('lists a class whose teacher was removed first, as needing a teacher', () => {
    const { duties } = buildStaffView(data(), '2026-12-30');
    expect(duties[0]).toMatchObject({ kind: 'class', title: 'Science · Sampaguita · Term 1', needsTeacher: true });
    expect(duties[1]).toMatchObject({ kind: 'advisory', needsTeacher: false });
  });

  it('treats a current acting teacher as cover, and an expired one as none', () => {
    const current = buildStaffView(data({ acting: [cover('2026-12-30')] }), '2026-12-30');
    expect(current.duties.find((d) => d.kind === 'class')).toMatchObject({ needsTeacher: false, acting: { teacherId: 't2' } });
    const expired = buildStaffView(data({ acting: [cover('2026-12-29')] }), '2026-12-30');
    expect(expired.duties.find((d) => d.kind === 'class')).toMatchObject({ needsTeacher: true, acting: null });
  });
});
