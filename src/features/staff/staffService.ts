import { supabase } from '../../lib/supabase';
import type { StaffData } from './staffModel';

function client() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

export async function fetchStaffData(schoolId: string): Promise<StaffData> {
  const db = client();
  const rows = async <T,>(table: string, columns: string) => {
    const { data, error } = await db.from(table).select(columns).eq('school_id', schoolId);
    if (error) throw new Error(`Could not load ${table.replaceAll('_', ' ')}.`);
    return (data ?? []) as unknown as T[];
  };
  const [teachers, memberships, offerings, sections, subjects, periods, acting] = await Promise.all([
    rows<StaffData['teachers'][number]>('teacher_profiles', 'id, membership_id, employment_status'),
    rows<StaffData['memberships'][number]>('school_memberships', 'id, profile_id, status'),
    rows<StaffData['offerings'][number]>('class_offerings', 'id, section_id, learning_area_id, academic_period_id, primary_teacher_id, status'),
    rows<StaffData['sections'][number]>('sections', 'id, name, adviser_teacher_id, status'),
    rows<StaffData['subjects'][number]>('learning_areas', 'id, title'),
    rows<StaffData['periods'][number]>('academic_periods', 'id, label'),
    rows<StaffData['acting'][number]>('teacher_assignments', 'class_offering_id, teacher_id, effective_to, is_active'),
  ]);
  const { data: profiles, error } = await db.from('profiles').select('id, display_name, email')
    .in('id', memberships.map((m) => m.profile_id));
  if (error) throw new Error('Could not load staff names.');
  return { teachers, memberships, offerings, sections, subjects, periods, acting, profiles: profiles ?? [] };
}

async function call(name: string, args: Record<string, unknown>) {
  const { error } = await client().rpc(name, args);
  // These functions raise messages written for the person using the screen.
  if (error) throw new Error(error.message);
}

export const removeStaffAccess = (membershipId: string, reason: string) =>
  call('remove_staff_access', { p_membership_id: membershipId, p_reason: reason });
export const restoreStaffAccess = (membershipId: string, reason: string) =>
  call('restore_staff_access', { p_membership_id: membershipId, p_reason: reason });
export const reassignClass = (offeringId: string, teacherId: string, reason: string, endsOn: string | null) =>
  call('reassign_class', { p_offering_id: offeringId, p_teacher_id: teacherId, p_reason: reason, p_ends_on: endsOn });
export const reassignAdvisory = (sectionId: string, teacherId: string, reason: string) =>
  call('reassign_advisory', { p_section_id: sectionId, p_teacher_id: teacherId, p_reason: reason });
