import { describe, expect, it } from 'vitest';

import { describeStep, formatOutcome, formatSkipped } from './formatVerify.ts';

describe('formatVerify', () => {
  it('describes each kind of step', () => {
    expect(describeStep({ kind: 'sync' })).toBe('repo-tools sync --check');
    expect(describeStep({ kind: 'script', dir: '.', script: 'lint' })).toBe(
      'npm run lint',
    );
    expect(
      describeStep({ kind: 'script', dir: 'packages/a', script: 'test' }),
    ).toBe('npm run test in packages/a');
    expect(describeStep({ kind: 'pack', dirs: ['.', 'packages/b'] })).toBe(
      'pack check: ., packages/b',
    );
  });

  it('groups skipped gates by package and reason', () => {
    expect(
      formatSkipped([
        { dir: '.', gate: 'knip', reason: 'no script' },
        { dir: 'packages/a', gate: 'lint', reason: 'no script' },
        { dir: '.', gate: 'docs', reason: "CI's Docs job runs it" },
        { dir: '.', gate: 'typecheck', reason: 'no script' },
      ]),
    ).toEqual([
      'verify: skipped in root (no script): knip, typecheck',
      'verify: skipped in packages/a (no script): lint',
      "verify: skipped in root (CI's Docs job runs it): docs",
    ]);
    expect(formatSkipped([])).toEqual([]);
  });

  it('closes with the outcome', () => {
    expect(formatOutcome(7, undefined)).toBe('verify: passed (7 steps)');
    expect(formatOutcome(2, { kind: 'script', dir: '.', script: 'lint' })).toBe(
      'verify: failed at npm run lint (2 steps passed before it)',
    );
  });
});
