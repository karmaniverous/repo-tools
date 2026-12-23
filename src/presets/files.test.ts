/**
 * The data presets: tsconfig and TypeDoc bases, the Prettier config, the
 * lefthook hooks and git-cliff's config, checked as the tools read them.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { resolveConfig } from 'prettier';
import { Application } from 'typedoc';
import { describe, expect, it } from 'vitest';

import { findPackageRoot } from '../sync/packageRoot.ts';
import { gitBash } from '../testing/gitBash.ts';
import { useTempRepos } from '../testing/tempRepo.ts';

const tempRepo = useTempRepos();
const root = findPackageRoot();
const tsc = join(root, 'node_modules/typescript/bin/tsc');

const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(join(root, path), 'utf8'));

/** The compiler options `tsc` resolves for a tsconfig extending `bases`. */
const showConfig = async (bases: string[]): Promise<unknown> => {
  const dir = await tempRepo({
    'tsconfig.json': { extends: bases.map((b) => join(root, b)) },
    'index.ts': '',
  });
  const out = execFileSync(process.execPath, [tsc, '--showConfig'], {
    cwd: dir,
    encoding: 'utf8',
  });
  return (JSON.parse(out) as { compilerOptions: unknown }).compilerOptions;
};

describe('tsconfig bases', () => {
  it('compose: a kind base keeps every base option', async () => {
    const base = await showConfig(['tsconfig/base.json']);
    expect(base).toMatchObject({ strict: true, noEmit: true });
    for (const kind of ['library', 'service'])
      expect(
        await showConfig(['tsconfig/base.json', `tsconfig/${kind}.json`]),
      ).toEqual(base);
  });

  it('give an app JSX and the DOM', async () => {
    expect(
      await showConfig(['tsconfig/base.json', 'tsconfig/app.json']),
    ).toMatchObject({
      strict: true,
      jsx: 'react-jsx',
      lib: ['es2023', 'dom', 'dom.iterable'],
    });
  });
});

describe('typedoc base', () => {
  it('names no paths, so every repo sets its own', async () => {
    const keys = Object.keys((await readJson('typedoc/base.json')) as object);
    for (const path of ['entryPoints', 'out', 'tsconfig', 'readme', 'json'])
      expect(keys).not.toContain(path);
  });

  it('checks all that TypeDoc does by default, and optional-properties.json all but properties', async () => {
    expect(await readJson('typedoc/base.json')).not.toHaveProperty(
      'requiredToBeDocumented',
    );
    const app = await Application.bootstrap({}, []);
    const kinds = app.options.getValue('requiredToBeDocumented');
    const { requiredToBeDocumented } = (await readJson(
      'typedoc/optional-properties.json',
    )) as { requiredToBeDocumented: string[] };
    expect([...requiredToBeDocumented, 'Property'].sort()).toEqual(
      [...kinds].sort(),
    );
  });
});

describe('prettier config', () => {
  it('resolves through the package.json "prettier" key', async () => {
    expect(await resolveConfig(join(root, 'src/index.ts'))).toEqual(
      await readJson('prettier/config.json'),
    );
  });
});

describe('cliff.toml', () => {
  it('links to whichever GitHub repo git-cliff is given', async () => {
    const text = await readFile(join(root, 'cliff.toml'), 'utf8');
    expect(text).toContain(
      '{{ remote.github.owner }}/{{ remote.github.repo }}',
    );
    expect(text).not.toMatch(/github\.com\/[\w-]+\/[\w-]+/);
  });
});

/** A temp git repo on `branch`: with one commit, or none yet when `unborn`. */
const repoOn = async (branch: string, unborn = false): Promise<string> => {
  const dir = await tempRepo({});
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('init', '--quiet', '--initial-branch', branch);
  if (unborn) return dir;
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    'commit',
    '--allow-empty',
    '--quiet',
    '-m',
    'init',
  );
  git('checkout', '--quiet', '-B', branch);
  return dir;
};

const bash = (script: string, cwd: string, ...args: string[]) =>
  spawnSync(gitBash(), [join(root, 'lefthook', script), ...args], {
    cwd,
    encoding: 'utf8',
  });

describe('branch-naming-policy', () => {
  it.each([
    'main',
    'feature/123-thing',
    'bugfix/x',
    'chore/deps',
    'release/1.2.3',
    'release/core/1.2.3-0',
    'feature/x-y_z',
  ])('allows %s', async (branch) => {
    expect(
      bash('pre-commit/branch-naming-policy', await repoOn(branch)).status,
    ).toBe(0);
  });

  it('allows the first commit of a new repo, and refuses it on a bad name', async () => {
    const policy = 'pre-commit/branch-naming-policy';
    const good = bash(policy, await repoOn('main', true));
    expect([good.status, good.stderr]).toEqual([0, '']);
    expect(bash(policy, await repoOn('dev', true)).status).toBe(1);
  });

  it.each(['dev', 'feat/x', 'release/1.2', 'release/a/b/1.2.3', 'claude/x'])(
    'refuses %s, listing the patterns',
    async (branch) => {
      const result = bash(
        'pre-commit/branch-naming-policy',
        await repoOn(branch),
      );
      expect(result.status).toBe(1);
      expect(result.stdout).toContain('Invalid branch name');
    },
  );
});

describe('add-issue', () => {
  it.each([
    ['feature/123-thing', 'fix it', '[123] fix it'],
    ['bugfix/abc-12-x', 'fix it', '[ABC-12] fix it'],
    ['feature/123-thing', '[123] fix it', '[123] fix it'],
    ['chore/deps', 'bump', 'bump'],
    ['main', 'bump', 'bump'],
  ])('on %s turns %j into %j', async (branch, message, expected) => {
    const dir = await repoOn(branch);
    const file = join(dir, 'MSG');
    await writeFile(file, message);
    expect(bash('prepare-commit-msg/add-issue', dir, file).status).toBe(0);
    expect((await readFile(file, 'utf8')).trim()).toBe(expected);
  });

  it('prefixes the first commit of a new repo, quietly', async () => {
    const dir = await repoOn('feature/7-x', true);
    const file = join(dir, 'MSG');
    await writeFile(file, 'start');
    const result = bash('prepare-commit-msg/add-issue', dir, file);
    expect([result.status, result.stderr]).toEqual([0, '']);
    expect((await readFile(file, 'utf8')).trim()).toBe('[7] start');
  });
});
