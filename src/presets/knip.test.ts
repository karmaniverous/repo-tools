import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { useTempRepos } from '../testing/tempRepo.ts';
import { createKnipConfig } from './knip.ts';

const tempRepo = useTempRepos();
const always = {
  ignoreExportsUsedInFile: true,
  node: { entry: ['server.js', expect.stringMatching(/^!\*\*\/test\//)] },
};

/** The files knip itself calls unused, with the config `createKnipConfig` gives. */
const unusedFiles = async (root: string) => {
  const config = await createKnipConfig({ root });
  await writeFile(join(root, 'knip.json'), JSON.stringify(config));
  const { stdout } = spawnSync(
    process.execPath,
    [
      resolve('node_modules/knip/bin/knip.js'),
      ...['--directory', root, '--include', 'files', '--reporter', 'json'],
    ],
    { encoding: 'utf8' },
  );
  const { issues } = z
    .object({ issues: z.array(z.object({ file: z.string() })) })
    .parse(JSON.parse(stdout));
  return issues.map(({ file }) => file).sort();
};

describe('createKnipConfig', () => {
  it('keeps only the globs that match a file, in the root shape', async () => {
    const root = await tempRepo({
      'package.json': { name: 'one' },
      'src/index.ts': '',
      'src/cli/one/index.ts': '',
      'scripts/gen/index.ts': '',
    });
    expect(await createKnipConfig({ root })).toEqual({
      ...always,
      entry: ['src/index.{ts,tsx}', 'src/cli/*/index.ts'],
      project: ['src/**/*.{ts,tsx}', 'scripts/**/*.{ts,mts,cts,js,mjs,cjs}'],
    });
  });

  it('gives the root and every package a workspace, but not a template package', async () => {
    const root = await tempRepo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'eslint.config.ts': '',
      'packages/core/package.json': { name: 'core' },
      'packages/core/src/index.ts': '',
      'packages/app/package.json': { name: 'app', private: true },
      'packages/app/src/main.tsx': '',
      'packages/template/package.json': { name: 'template' },
      'packages/template/gitignore': '',
    });
    expect(await createKnipConfig({ root })).toStrictEqual({
      ...always,
      workspaces: {
        '.': { project: ['*.{ts,mts,cts}'] },
        'packages/app': {
          entry: ['src/main.tsx'],
          project: ['src/**/*.{ts,tsx}'],
        },
        'packages/core': {
          entry: ['src/index.{ts,tsx}'],
          project: ['src/**/*.{ts,tsx}'],
        },
      },
    });
  });

  it('gives a template package only its override', async () => {
    const root = await tempRepo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/template/package.json': { name: 'template' },
      'packages/template/gitignore': '',
      'packages/template/src/index.ts': '',
    });
    const override = { ignoreDependencies: ['eslint'] };
    expect(
      await createKnipConfig({
        root,
        overrides: { 'packages/template': override },
      }),
    ).toEqual({
      ...always,
      workspaces: { '.': {}, 'packages/template': override },
    });
  });

  it('accepts the Rollup config plugin a workspace package’s script gets from repo-tools', async () => {
    const build = 'rollup --config rollup.config.ts --configPlugin typescript';
    const root = await tempRepo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/a/package.json': { name: 'a', scripts: { build } },
      'packages/b/package.json': { name: 'b', scripts: { build: 'tsc' } },
      'packages/c/package.json': { name: 'c', scripts: {} },
      'packages/d/package.json': {
        name: 'd',
        scripts: { build: 'npm run build:d', 'build:d': build },
      },
    });
    expect(await createKnipConfig({ root })).toEqual({
      ...always,
      workspaces: {
        '.': {},
        'packages/a': { ignoreDependencies: ['@rollup/plugin-typescript'] },
        'packages/b': {},
        'packages/c': {},
        'packages/d': { ignoreDependencies: ['@rollup/plugin-typescript'] },
      },
    });
    const alone = await tempRepo({
      'package.json': { name: 'one', scripts: { build } },
    });
    expect(await createKnipConfig({ root: alone })).toEqual({
      ...always,
    });
  });

  it('gives a package with no TypeScript an empty workspace', async () => {
    const root = await tempRepo({ 'package.json': { name: 'one' } });
    expect(await createKnipConfig({ root })).toEqual({
      ...always,
    });
  });

  it('merges overrides: arrays join without repeats, other values replace', async () => {
    const root = await tempRepo({
      'package.json': { name: 'one' },
      'src/index.ts': '',
    });
    expect(
      await createKnipConfig({
        root,
        overrides: {
          '.': {
            entry: ['scripts/*.ts', 'src/index.{ts,tsx}'],
            project: 'src/**',
            ignore: ['gen/**'],
          },
        },
      }),
    ).toEqual({
      ...always,
      entry: ['src/index.{ts,tsx}', 'scripts/*.ts'],
      project: 'src/**',
      ignore: ['gen/**'],
    });
  });

  const shapes = {
    'every package of a workspaces repo': ['packages/a/', 'scripts/*.test.mjs'],
    'a single package, whose script names no test files': ['', ''],
  };
  it.each(Object.entries(shapes))(
    'has knip find unused scripts and test helpers in %s',
    async (_name, [dir, tests]) => {
      const scripts = {
        'test:root': `node --test ${tests}`,
        gen: 'node scripts/gen.mjs',
      };
      const root = await tempRepo({
        'package.json':
          dir === ''
            ? { name: 'a', scripts }
            : { private: true, workspaces: ['packages/*'], scripts },
        'scripts/gen.mjs': "import './used.mjs';",
        'scripts/used.mjs': '',
        'scripts/unused.mjs': '',
        'scripts/one.test.mjs': "import './tested.mjs';",
        'scripts/tested.mjs': '',
        ...(dir === '' ? {} : { [`${dir}package.json`]: { name: 'a' } }),
        [`${dir}src/index.ts`]: '',
        [`${dir}src/test/unused.ts`]: '',
        [`${dir}src/test/helper.ts`]: '',
        [`${dir}src/test/one.test.ts`]: "import './helper.ts';",
        [`${dir}scripts/gone.cjs`]: '',
      });
      expect(await unusedFiles(root)).toEqual(
        [
          `${dir}scripts/gone.cjs`,
          `${dir}src/test/unused.ts`,
          'scripts/unused.mjs',
        ].sort(),
      );
    },
  );

  it.each([
    ['the root', 'package.json', 'devDependencies'],
    ['the package', 'packages/a/package.json', 'dependencies'],
    ['the package', 'packages/a/package.json', 'devDependencies'],
    ['the package', 'packages/a/package.json', 'optionalDependencies'],
    ['the package', 'packages/a/package.json', 'peerDependencies'],
  ])(
    'ignores no Rollup config plugin that %s lists: %s %s',
    async (_name, lister, kind) => {
      const listed = (path: string) =>
        path === lister ? { [kind]: { '@rollup/plugin-typescript': '1' } } : {};
      const root = await tempRepo({
        'package.json': {
          private: true,
          workspaces: ['packages/*'],
          ...listed('package.json'),
        },
        'packages/a/package.json': {
          name: 'a',
          scripts: { build: 'rollup -c --configPlugin typescript' },
          ...listed('packages/a/package.json'),
        },
      });
      expect(await createKnipConfig({ root })).toEqual({
        ...always,
        workspaces: { '.': {}, 'packages/a': {} },
      });
    },
  );

  it('refuses an override for a workspace that does not exist', async () => {
    const root = await tempRepo({ 'package.json': { name: 'one' } });
    await expect(
      createKnipConfig({ root, overrides: { 'packages/x': {} } }),
    ).rejects.toThrow('createKnipConfig: no workspace at packages/x');
  });

  it('refuses an unknown option', async () => {
    await expect(
      // @ts-expect-error -- not an option
      createKnipConfig({ other: 1 }),
    ).rejects.toThrow(/other/);
  });
});
