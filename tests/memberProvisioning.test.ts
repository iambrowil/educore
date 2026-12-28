import { describe, expect, it } from 'vitest';
import { teacherInviteSchema } from '../server/memberProvisioning';

describe('teacher invitation input', () => {
  it('normalizes whitespace and applies safe defaults', () => {
    const parsed = teacherInviteSchema.parse({
      email: '  teacher@example.edu.ph  ',
      displayName: '  Maria Santos  ',
    });
    expect(parsed).toEqual({
      email: 'teacher@example.edu.ph',
      displayName: 'Maria Santos',
      employeeNumber: '',
      positionTitle: 'Teacher',
    });
  });

  it('rejects malformed email addresses', () => {
    expect(teacherInviteSchema.safeParse({
      email: 'not-an-email',
      displayName: 'Maria Santos',
    }).success).toBe(false);
  });

  it('rejects empty or excessively long names', () => {
    expect(teacherInviteSchema.safeParse({
      email: 'teacher@example.edu.ph',
      displayName: ' ',
    }).success).toBe(false);
    expect(teacherInviteSchema.safeParse({
      email: 'teacher@example.edu.ph',
      displayName: 'x'.repeat(121),
    }).success).toBe(false);
  });
});
