import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION } from '../src/features/grading/calculationEngine';

describe('grading engine version registry', () => {
  it('has a migration registering the current ENGINE_VERSION', () => {
    const dir = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
    const sql = readdirSync(dir).map((name) => readFileSync(dir + name, 'utf8')).join('\n');
    expect(sql).toContain(`('${ENGINE_VERSION}', 'not_approved'`);
  });
});
