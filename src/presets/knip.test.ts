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
    });
    expect(await createKnipConfig({ root })).toEqual({
      entry: ['src/index.{ts,tsx}', 'src/cli/*/index.ts'],
      project: ['src/**/*.{ts,tsx}'],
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

  it('gives a package with no TypeScript an empty workspace', async () => {
    const root = await tempRepo({ 'package.json': { name: 'one' } });
    expect(await createKnipConfig({ root })).toEqual({});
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
