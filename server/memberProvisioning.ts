import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';

export const teacherInviteSchema = z.object({
  email: z.string().trim().email().max(254),
  displayName: z.string().trim().min(2).max(120),
  employeeNumber: z.string().trim().max(40).optional().default(''),
  positionTitle: z.string().trim().max(120).optional().default('Teacher'),
});

export type TeacherInviteInput = z.infer<typeof teacherInviteSchema>;

interface ProvisionResult {
  ok: boolean;
  status?: number;
  error?: string;
  teacherId?: string;
}

export async function provisionTeacherAccount(
  admin: SupabaseClient,
  schoolId: string,
  input: TeacherInviteInput,
): Promise<ProvisionResult> {
  const email = input.email.toLowerCase();
  const { data: role, error: roleError } = await admin
    .from('role_definitions')
    .select('id')
    .eq('role_key', 'teacher')
    .is('school_id', null)
    .eq('is_active', true)
    .eq('is_platform_role', false)
    .maybeSingle();

  if (roleError || !role?.id) {
    return { ok: false, status: 503, error: 'The teacher role is not available. Confirm the identity and RBAC migrations are applied.' };
  }

  const { data: invitation, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { display_name: input.displayName },
  });

  if (inviteError || !invitation.user) {
    const alreadyExists = /already|registered|exists/i.test(inviteError?.message ?? '');
    return {
      ok: false,
      status: alreadyExists ? 409 : 502,
      error: alreadyExists
        ? 'An account with this email may already exist. Link the existing account through the account-management workflow.'
        : 'The invitation could not be sent. Check the school email / Supabase Auth configuration.',
    };
  }

  const userId = invitation.user.id;
  let membershipId: string | null = null;
  let teacherId: string | null = null;

  const rollback = async () => {
    if (teacherId) await admin.from('teacher_profiles').delete().eq('id', teacherId).eq('school_id', schoolId);
    if (membershipId) {
      await admin.from('membership_roles').delete().eq('membership_id', membershipId).eq('school_id', schoolId);
      await admin.from('school_memberships').delete().eq('id', membershipId).eq('school_id', schoolId);
    }
    await admin.from('profiles').delete().eq('id', userId);
    await admin.auth.admin.deleteUser(userId);
  };

  try {
    const { error: profileError } = await admin.from('profiles').insert({
      id: userId,
      email,
      display_name: input.displayName,
      is_active: true,
    });
    if (profileError) throw profileError;

    const { data: membership, error: membershipError } = await admin
      .from('school_memberships')
      .insert({ school_id: schoolId, profile_id: userId, status: 'active' })
      .select('id')
      .single();
    if (membershipError || !membership) throw membershipError ?? new Error('Membership creation failed.');
    membershipId = membership.id;

    const { error: roleAssignmentError } = await admin.from('membership_roles').insert({
      school_id: schoolId,
      membership_id: membershipId,
      role_id: role.id,
      is_active: true,
    });
    if (roleAssignmentError) throw roleAssignmentError;

    const { data: teacher, error: teacherError } = await admin
      .from('teacher_profiles')
      .insert({
        school_id: schoolId,
        membership_id: membershipId,
        employee_number: input.employeeNumber || null,
        position_title: input.positionTitle || 'Teacher',
        employment_status: 'active',
      })
      .select('id')
      .single();
    if (teacherError || !teacher) throw teacherError ?? new Error('Teacher profile creation failed.');
    teacherId = teacher.id;

    return { ok: true, teacherId: teacher.id };
  } catch {
    await rollback();
    return {
      ok: false,
      status: 500,
      error: 'The teacher account could not be fully provisioned. Any partially created records were rolled back; check for an existing email or employee number.',
    };
  }
}
