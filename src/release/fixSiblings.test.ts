import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { git, gitRepoOf } from '../testing/gitRepo.ts';
import { registryToken, usePrivateRegistry } from '../testing/registry.ts';
import { writeFiles } from '../testing/repoFiles.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { npmOutput } from '../util/npm.ts';
import { fixSiblings, formatFix } from './fixSiblings.ts';

const repo = useTempRepos();
const serve = usePrivateRegistry();

/** A repo whose registry has `core` 1.0.0 alone, and whose `core` and `sdk` are as given. */
const setUp = async (
  core: object,
  sdk: object,
  scripts: Record<string, string> = {},
) => {
  const root = await gitRepoOf(repo, {
    'package.json': { private: true, workspaces: ['packages/*'], scripts },
    'packages/core/package.json': { name: 'core', ...core },
    'packages/sdk/package.json': { name: 'sdk', version: '1.0.0', ...sdk },
    'core.tgz': 'not opened',
  });
  const host = await serve(join(root, 'core.tgz'), 'core');
  await writeFiles(root, {
    '.npmrc': `registry=http://${host}/\n//${host}/:_authToken=${registryToken}\n`,
    // As `npm install` leaves it when the ranges take their siblings.
    'package-lock.json': { lockfileVersion: 3, packages: {} },
  });
  const dir = join(root, 'packages/sdk');
  const read = (file: string) => readFile(join(dir, file), 'utf8');
  return { root, dir, read };
};

const lock = '../../package-lock.json';

describe('fixSiblings', () => {
  it('raises each range that leaves out a published version, and updates the lockfile', async () => {
    const { dir, read } = await setUp(
      { version: '1.0.0' },
      {
        dependencies: { core: '^0.9.0' },
        peerDependencies: { core: '~0.8.0' },
        devDependencies: { core: '*' },
      },
    );
    const fix = await fixSiblings(dir);
    expect(JSON.parse(await read('package.json'))).toEqual({
      name: 'sdk',
      version: '1.0.0',
      dependencies: { core: '^1.0.0' },
      peerDependencies: { core: '~1.0.0' },
      devDependencies: { core: '*' },
    });
    expect(JSON.parse(await read(lock))).toMatchObject({
      packages: {
        'packages/sdk': { dependencies: { core: '^1.0.0' } },
        'node_modules/core': { resolved: 'packages/core', link: true },
      },
    });
    expect(formatFix(fix)).toBe(
      [
        'dependencies: core ^0.9.0 -> ^1.0.0',
        'peerDependencies: core ~0.8.0 -> ~1.0.0',
        '',
        'Commit this before you release:',
        '  git add package.json ../../package-lock.json',
        '  git commit -m "chore(deps): take core 1.0.0" package.json ../../package-lock.json',
      ].join('\n'),
    );
  });

  it('removes the published copy the old range had installed', async () => {
    const { root, dir } = await setUp({ version: '1.0.0' }, {});
    const old = { name: 'core', version: '0.9.0' };
    await writeFiles(root, {
      'old/package.json': old,
      'packages/sdk/package.json': {
        name: 'sdk',
        version: '1.0.0',
        dependencies: { core: '^0.9.0' },
      },
    });
    const copy = join(dir, 'node_modules/core');
    npmOutput(['pack', './old', '--silent'], root);
    // A lockfile that gives sdk a copy of its own, as npm writes one.
    await writeFiles(root, {
      'package-lock.json': {
        lockfileVersion: 3,
        packages: {
          '': { workspaces: ['packages/*'] },
          'node_modules/core': { resolved: 'packages/core', link: true },
          'node_modules/sdk': { resolved: 'packages/sdk', link: true },
          'packages/core': { version: '1.0.0' },
          'packages/sdk': {
            version: '1.0.0',
            dependencies: { core: '^0.9.0' },
          },
          'packages/sdk/node_modules/core': {
            version: '0.9.0',
            resolved: 'file:core-0.9.0.tgz',
          },
        },
      },
    });
    npmOutput(['install', '--no-audit', '--no-fund'], root);
    expect(existsSync(copy)).toBe(true);
    await fixSiblings(dir);
    expect(existsSync(copy)).toBe(false);
  });

  it('changes nothing when the version is not published', async () => {
    const { dir, read } = await setUp(
      { version: '1.1.0' },
      { dependencies: { core: '^1.0.0', other: '1' }, extra: 1 },
    );
    await writeFiles(dir, {
      'package.json': '{"name":"sdk","dependencies":{"core":"^0.9.0"}}',
    });
    const before = [await read('package.json'), await read(lock)];
    const fix = await fixSiblings(dir, {
      write: () => undefined,
      interval: 1,
      tries: 1,
    });
    expect(fix).toMatchObject({ raised: [], files: [] });
    expect(formatFix(fix)).toMatch(
      /^npm doesn't show core 1\.1\.0\.\nNothing was changed\. .*release it first\. .*sign in/,
    );
    expect([await read('package.json'), await read(lock)]).toEqual(before);
  });

  it('asks the registry a sibling is published to', async () => {
    const registry = 'http://127.0.0.1:1/';
    const { dir } = await setUp(
      { version: '1.0.0', publishConfig: { registry } },
      { dependencies: { core: '^0.9.0' } },
    );
    await writeFiles(join(dir, '../..'), { '.npmrc': 'fetch-retries=0\n' });
    await expect(fixSiblings(dir)).rejects.toThrow(
      /^Cannot ask the registry for core 1\.0\.0: .*127\.0\.0\.1:1/,
    );
  });

  it('takes a private sibling without asking for it', async () => {
    const { dir, read } = await setUp(
      { version: '3.0.0', private: true },
      { private: true, devDependencies: { core: '^2.0.0' } },
    );
    await fixSiblings(dir);
    expect(await read('package.json')).toContain('^3.0.0');
  });

  it('puts package.json and the lockfile back when npm install fails', async () => {
    const { dir, read } = await setUp(
      { version: '1.0.0' },
      { dependencies: { core: '^0.9.0' } },
      { prepare: 'exit 1' },
    );
    const before = [await read('package.json'), await read(lock)];
    await expect(fixSiblings(dir)).rejects.toThrow(
      /\npackage\.json and package-lock\.json are as they were\.$/,
    );
    expect([await read('package.json'), await read(lock)]).toEqual(before);
  });

  it('asks for no commit when the fix only undoes a change', async () => {
    const { root, dir, read } = await setUp(
      { version: '1.0.0' },
      { dependencies: { core: '^0.9.0' } },
    );
    await fixSiblings(dir);
    git(root, 'add', '.');
    git(root, 'commit', '-m', 'x');
    const lowered = (await read('package.json')).replace('^1.0.0', '^0.9.0');
    await writeFiles(dir, { 'package.json': lowered });
    expect(formatFix(await fixSiblings(dir))).toBe(
      'dependencies: core ^0.9.0 -> ^1.0.0',
    );
  });

  it('names no lockfile that git ignores', async () => {
    const { root, dir } = await setUp(
      { version: '1.0.0' },
      { dependencies: { core: '^0.9.0' } },
    );
    await writeFiles(root, { '.gitignore': 'package-lock.json\n' });
    expect((await fixSiblings(dir)).files).toEqual(['package.json']);
  });

  it('names a lockfile it makes, and removes it when npm install fails', async () => {
    const sdk = { dependencies: { core: '^0.9.0' } };
    const made = await setUp({ version: '1.0.0' }, sdk);
    await rm(join(made.dir, lock));
    git(made.root, 'config', 'status.showUntrackedFiles', 'no');
    const fix = await fixSiblings(made.dir);
    expect(fix.files).toEqual(['package.json', lock]);

    // The commands it prints must take a file git doesn't know yet.
    const [, add, commit] = formatFix(fix).split(/\n {2}/);
    expect(add).toMatch(/^git add /);
    expect(commit).toMatch(/^git commit /);
    git(made.dir, ...add.split(' ').slice(1));
    git(made.dir, 'commit', '-m', 'x', ...fix.files);

    const failed = await setUp({ version: '1.0.0' }, sdk, {
      prepare: 'exit 1',
    });
    await rm(join(failed.dir, lock));
    await expect(fixSiblings(failed.dir)).rejects.toThrow();
    expect(existsSync(join(failed.dir, lock))).toBe(false);
  });

  it.each([
    ['a range for a newer version', { version: '1.0.0' }],
    ['a sibling with no version', {}],
  ])('leaves %s alone', async (_name, core) => {
    const { dir, read } = await setUp(core, {
      dependencies: { core: '^2.0.0' },
    });
    const before = await read('package.json');
    expect(formatFix(await fixSiblings(dir))).toBe('No range to raise.');
    expect(await read('package.json')).toBe(before);
  });
});
