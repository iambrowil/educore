import { describe, expect, it, vi } from 'vitest';
import { provisionStudentAccount, studentInviteSchema } from '../server/studentProvisioning';
import type { SupabaseClient } from '@supabase/supabase-js';

interface StudentFixture {
  id: string;
  auth_user_id: string | null;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  suffix: string | null;
  status: string;
}

const ACTIVE_STUDENT: StudentFixture = {
  id: '618d71b5-4314-44b3-8bc8-76d000ec4508',
  auth_user_id: null,
  first_name: 'Alex',
  middle_name: null,
  last_name: 'Learner',
  suffix: null,
  status: 'active',
};

function makeLookupAdmin(student: StudentFixture | null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: student, error: null });
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle,
  };
  const inviteUserByEmail = vi.fn();
  const admin = {
    from: vi.fn(() => query),
    auth: { admin: { inviteUserByEmail } },
  } as unknown as SupabaseClient;
  return { admin, maybeSingle, inviteUserByEmail };
}

describe('student invitation input', () => {
  it('trims and normalizes email addresses', () => {
    expect(studentInviteSchema.parse({
      studentId: ACTIVE_STUDENT.id,
      email: '  LEARNER@example.edu.ph  ',
    })).toEqual({
      studentId: ACTIVE_STUDENT.id,
      email: 'LEARNER@example.edu.ph',
    });
  });

  it('rejects malformed student IDs and email addresses', () => {
    expect(studentInviteSchema.safeParse({
      studentId: 'not-a-uuid',
      email: 'learner@example.edu.ph',
    }).success).toBe(false);
    expect(studentInviteSchema.safeParse({
      studentId: ACTIVE_STUDENT.id,
      email: 'not-an-email',
    }).success).toBe(false);
  });
});

describe('student account provisioning guardrails', () => {
  it('does not send an invitation when the learner is not found', async () => {
    const { admin, inviteUserByEmail } = makeLookupAdmin(null);
    const result = await provisionStudentAccount(admin, 'school-id', {
      studentId: ACTIVE_STUDENT.id,
      email: 'learner@example.edu.ph',
    });

    expect(result).toMatchObject({ ok: false, status: 404 });
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  it('does not send an invitation for a learner already linked to an account', async () => {
    const { admin, inviteUserByEmail } = makeLookupAdmin({
      ...ACTIVE_STUDENT,
      auth_user_id: '8a7d5d15-7f62-4c85-ae9d-61b10f09e6dd',
    });
    const result = await provisionStudentAccount(admin, 'school-id', {
      studentId: ACTIVE_STUDENT.id,
      email: 'learner@example.edu.ph',
    });

    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });
});
