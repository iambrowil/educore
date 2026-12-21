import { env } from 'node:process';
import { afterEach, describe, expect, it } from 'vitest';
import { assertDeveloperPasscodeConfigured } from '../server/developerAuth';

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
