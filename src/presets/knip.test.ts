import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { createKnipConfig } from './knip.ts';

const tempRepo = useTempRepos();

describe('createKnipConfig', () => {
  it('keeps only the globs that match a file, in the root shape', async () => {
    const root = await tempRepo({
      'package.json': { name: 'one' },
      'src/index.ts': '',
      'src/cli/one/index.ts': '',
      'scripts/gen/index.ts': '',
    });
    expect(await createKnipConfig({ root })).toEqual({
      ignoreExportsUsedInFile: true,
      entry: ['src/index.{ts,tsx}', 'src/cli/*/index.ts'],
      project: ['src/**/*.{ts,tsx}', 'scripts/**/*.{ts,mts,cts}'],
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
    expect(await createKnipConfig({ root })).toEqual({
      ignoreExportsUsedInFile: true,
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
      ignoreExportsUsedInFile: true,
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
      ignoreExportsUsedInFile: true,
    });
  });

  it('gives a package with no TypeScript an empty workspace', async () => {
    const root = await tempRepo({ 'package.json': { name: 'one' } });
    expect(await createKnipConfig({ root })).toEqual({
      ignoreExportsUsedInFile: true,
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
      ignoreExportsUsedInFile: true,
      entry: ['src/index.{ts,tsx}', 'scripts/*.ts'],
      project: 'src/**',
      ignore: ['gen/**'],
    });
  });

  it('refuses an override for a workspace that does not exist', async () => {
    const root = await tempRepo({ 'package.json': { name: 'one' } });
    await expect(
      createKnipConfig({ root, overrides: { 'packages/x': {} } }),
    ).rejects.toThrow('createKnipConfig: no workspace at packages/x');
  });

  it('refuses an unknown option', async () => {
    await expect(
      createKnipConfig({ other: 1 } as Parameters<typeof createKnipConfig>[0]),
    ).rejects.toThrow(/other/);
  });
});
