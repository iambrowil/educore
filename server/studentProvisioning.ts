import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';

export const studentInviteSchema = z.object({
  studentId: z.string().uuid(),
  email: z.string().trim().email().max(254),
});

export type StudentInviteInput = z.infer<typeof studentInviteSchema>;

interface StudentProvisionResult {
  ok: boolean;
  status?: number;
  error?: string;
  studentId?: string;
}

/**
 * Invites a learner for an existing school-scoped student record.
 * The learner does not receive a staff membership or any elevated role.
 * A profile row is created only so the existing is_student_self() helper can
 * resolve the auth user; the student profile remains the source of school access.
 */
export async function provisionStudentAccount(
  admin: SupabaseClient,
  schoolId: string,
  input: StudentInviteInput,
): Promise<StudentProvisionResult> {
  const email = input.email.toLowerCase();
  const { data: student, error: studentError } = await admin
    .from('student_profiles')
    .select('id, auth_user_id, first_name, middle_name, last_name, suffix, status')
    .eq('school_id', schoolId)
    .eq('id', input.studentId)
    .maybeSingle();

  if (studentError) {
    return { ok: false, status: 500, error: 'Could not verify the learner record.' };
  }
  if (!student || student.status !== 'active') {
    return { ok: false, status: 404, error: 'Active learner record was not found in this school.' };
  }
  if (student.auth_user_id) {
    return { ok: false, status: 409, error: 'This learner is already linked to a login account.' };
  }

  const displayName = [student.first_name, student.middle_name, student.last_name, student.suffix]
    .filter((part) => typeof part === 'string' && part.trim().length > 0)
    .join(' ');

  const { data: invitation, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { display_name: displayName, account_type: 'student' },
  });
  if (inviteError || !invitation.user) {
    const alreadyExists = /already|registered|exists/i.test(inviteError?.message ?? '');
    return {
      ok: false,
      status: alreadyExists ? 409 : 502,
      error: alreadyExists
        ? 'An account with this email already exists. Existing-account linking must be completed through the verified account-linking workflow.'
        : 'The invitation could not be sent. Check the school email / Supabase Auth configuration.',
    };
  }

  const userId = invitation.user.id;
  let profileCreated = false;

  const rollback = async () => {
    // Clear by the newly-created user ID even if the request lost its response
    // after the database committed the conditional link update.
    await admin.from('student_profiles')
      .update({ auth_user_id: null })
      .eq('school_id', schoolId)
      .eq('id', student.id)
      .eq('auth_user_id', userId);
    if (profileCreated) {
      await admin.from('profiles').delete().eq('id', userId);
    }
    await admin.auth.admin.deleteUser(userId);
  };

  try {
    const { error: profileError } = await admin.from('profiles').insert({
      id: userId,
      email,
      display_name: displayName,
      is_active: true,
    });
    if (profileError) throw profileError;
    profileCreated = true;

    // Conditional update prevents two simultaneous invitations from linking
    // separate auth users to the same learner.
    const { data: linked, error: linkError } = await admin
      .from('student_profiles')
      .update({ auth_user_id: userId })
      .eq('school_id', schoolId)
      .eq('id', student.id)
      .is('auth_user_id', null)
      .select('id')
      .maybeSingle();

    if (linkError || !linked) {
      throw linkError ?? new Error('Learner account was linked by another request.');
    }
    return { ok: true, studentId: student.id };
  } catch {
    await rollback();
    return {
      ok: false,
      status: 500,
      error: 'The learner account could not be fully linked. Partial records were rolled back; verify the email and try again.',
    };
  }
}
