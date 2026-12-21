import { describe, expect, it } from 'vitest';

import { type PlanInput, type PlanPackage, planVerify } from './plan.ts';

const scripts = (...names: string[]) =>
  Object.fromEntries(names.map((n) => [n, `run ${n}`]));

const all = scripts(
  'format:check',
  'lint',
  'typecheck',
  'knip',
  'docs',
  'test',
  'build',
  'verify:repo',
);

const pkg = (dir: string, over: Partial<PlanPackage> = {}): PlanPackage => ({
  dir,
  scripts: scripts('lint', 'typecheck', 'test', 'build'),
  publishable: true,
  template: false,
  ...over,
});

const rootRepo = (over: Partial<PlanInput> = {}): PlanInput => ({
  shape: 'root',
  rootScripts: all,
  packages: [pkg('.', { scripts: all })],
  ci: false,
  ...over,
});

const names = (input: PlanInput) =>
  planVerify(input).steps.map((s) =>
    s.kind === 'script'
      ? `${s.dir} ${s.script}`
      : s.kind === 'pack'
        ? `pack ${s.dirs.join(',')}`
        : 'sync',
  );

describe('planVerify', () => {
  it('runs each gate once in the root shape, in the spec order', () => {
    expect(names(rootRepo())).toEqual([
      'sync',
      '. format:check',
      '. lint',
      '. typecheck',
      '. knip',
      '. docs',
      '. test',
      '. build',
      'pack .',
      '. verify:repo',
    ]);
  });

  it('runs the root gates, then each package in the order given, then pack and verify:repo', () => {
    const input: PlanInput = {
      shape: 'workspaces',
      rootScripts: scripts(
        'format:check',
        'lint',
        'knip',
        'docs',
        'verify:repo',
      ),
      packages: [
        pkg('packages/core'),
        pkg('packages/app', { publishable: false, scripts: scripts('test') }),
      ],
      ci: false,
    };
    expect(names(input)).toEqual([
      'sync',
      '. format:check',
      '. lint',
      '. knip',
      '. docs',
      'packages/core lint',
      'packages/core typecheck',
      'packages/core test',
      'packages/core build',
      'packages/app test',
      'pack packages/core',
      '. verify:repo',
    ]);
    expect(planVerify(input).skipped).toEqual([
      { dir: '.', gate: 'typecheck', reason: 'no script' },
      { dir: 'packages/app', gate: 'lint', reason: 'no script' },
      { dir: 'packages/app', gate: 'typecheck', reason: 'no script' },
      { dir: 'packages/app', gate: 'build', reason: 'no script' },
    ]);
  });

  it('skips the pack check and the root docs with --ci, saying which job runs them', () => {
    const plan = planVerify(rootRepo({ ci: true }));
    expect(plan.steps).not.toContainEqual(
      expect.objectContaining({ kind: 'pack' }),
    );
    expect(plan.steps).not.toContainEqual(
      expect.objectContaining({ script: 'docs' }),
    );
    expect(plan.skipped).toEqual([
      { dir: '.', gate: 'docs', reason: "CI's Docs job runs it" },
      { dir: '.', gate: 'pack check', reason: "CI's Pack job runs it" },
    ]);
  });

  it('plans no pack check when nothing is published', () => {
    const plan = planVerify(
      rootRepo({ packages: [pkg('.', { scripts: all, publishable: false })] }),
    );
    expect(plan.steps.map((s) => s.kind)).not.toContain('pack');
    expect(plan.skipped).toEqual([]);
  });

  it('leaves template packages alone: no gates and no pack check', () => {
    const input: PlanInput = {
      shape: 'workspaces',
      rootScripts: scripts('lint'),
      packages: [
        pkg('packages/template', {
          template: true,
          scripts: scripts('docs', 'lint'),
        }),
      ],
      ci: false,
    };
    expect(names(input)).toEqual(['sync', '. lint']);
    expect(planVerify(input).skipped).toContainEqual({
      dir: 'packages/template',
      gate: 'all',
      reason: 'template package',
    });
  });

  it('accepts a repo whose only gate is verify:repo', () => {
    expect(
      names({
        shape: 'root',
        rootScripts: scripts('verify:repo'),
        packages: [
          pkg('.', { scripts: scripts('verify:repo'), publishable: false }),
        ],
        ci: false,
      }),
    ).toEqual(['sync', '. verify:repo']);
  });

  it('fails a repo with no gate scripts at all', () => {
    expect(() =>
      planVerify({
        shape: 'root',
        rootScripts: {},
        packages: [pkg('.', { scripts: {} })],
        ci: false,
      }),
    ).toThrow(
      'No gate scripts to run in this root repo: add format:check, lint, typecheck, knip, docs, test, build or verify:repo',
    );
  });

  it('fails when a package other than the root has a docs script', () => {
    expect(() =>
      planVerify({
        shape: 'workspaces',
        rootScripts: all,
        packages: [
          pkg('packages/a', { scripts: scripts('docs') }),
          pkg('packages/b'),
          pkg('packages/c', { scripts: scripts('docs') }),
        ],
        ci: false,
      }),
    ).toThrow(
      'Docs are built only at the repo root; remove the docs script from packages/a, packages/c',
    );
  });
});
