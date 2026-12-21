import { env } from 'node:process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertDeveloperPasscodeConfigured,
  claimInitialDeveloperPasscode,
} from '../server/developerAuth';

const originalPasscode = env.DEVELOPER_PASSCODE;

afterEach(() => {
  if (originalPasscode === undefined) {
    delete env.DEVELOPER_PASSCODE;
  } else {
    env.DEVELOPER_PASSCODE = originalPasscode;
  }
});

describe('production developer passcode configuration', () => {
  it('fails closed when production has no server-side passcode', () => {
    delete env.DEVELOPER_PASSCODE;
    expect(() => assertDeveloperPasscodeConfigured(true)).toThrow(
      /DEVELOPER_PASSCODE must be configured/,
    );
  });

  it('allows production startup when a server-side passcode is configured', () => {
    env.DEVELOPER_PASSCODE = 'a-strong-test-passcode';
    expect(() => assertDeveloperPasscodeConfigured(true)).not.toThrow();
  });

  it('keeps first-run setup available in non-production environments', () => {
    delete env.DEVELOPER_PASSCODE;
    expect(() => assertDeveloperPasscodeConfigured(false)).not.toThrow();
  });
});

describe('developer first-run passcode claiming', () => {
  it('allows only one winner when two setup requests arrive concurrently', async () => {
    delete env.DEVELOPER_PASSCODE;

    const results = await Promise.all([
      claimInitialDeveloperPasscode('first-test-passcode'),
      claimInitialDeveloperPasscode('second-test-passcode'),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(
      results.filter((result) => !result.ok && result.status === 409),
    ).toHaveLength(1);
  });
});
