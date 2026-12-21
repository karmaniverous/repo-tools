import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { detectKindsAt } from './kindsAt.ts';

const tempRepo = useTempRepos();

const workspaces = {
  'package.json': { private: true, workspaces: ['packages/*'] },
  'packages/lib/package.json': { name: 'lib' },
  'packages/service/package.json': { name: 'service', private: true },
  'packages/web/package.json': {
    name: 'web',
    private: true,
    devDependencies: { vite: '*' },
  },
  'packages/template/package.json': { name: 'template' },
  'packages/template/gitignore': '',
};

describe('detectKindsAt', () => {
  it('gives a single-package repo its own kinds', async () => {
    const root = await tempRepo({ 'package.json': { name: 'one' } });
    expect(await detectKindsAt(root)).toEqual(['library']);
  });

  it('gives a workspaces root every non-template package’s kinds, once each', async () => {
    const root = await tempRepo(workspaces);
    expect(await detectKindsAt(root)).toEqual(['library', 'service', 'app']);
  });

  it.each([
    ['packages/lib', ['library']],
    ['packages/service', ['service']],
    ['packages/web', ['app']],
    ['packages/template', []],
  ])('gives the workspace package at %s its own kinds', async (dir, kinds) => {
    const root = await tempRepo(workspaces);
    expect(await detectKindsAt(join(root, dir))).toEqual(kinds);
  });

  it('treats a package under a workspaces root but outside its patterns as its own repo', async () => {
    const root = await tempRepo({
      ...workspaces,
      'tools/x/package.json': { name: 'x' },
    });
    expect(await detectKindsAt(join(root, 'tools/x'))).toEqual(['library']);
  });

  it('gives a workspaces root inside another its own packages’ kinds', async () => {
    const root = await tempRepo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/inner/package.json': {
        private: true,
        workspaces: ['pkgs/*'],
      },
      'packages/inner/pkgs/lib/package.json': { name: 'lib' },
    });
    expect(await detectKindsAt(join(root, 'packages/inner'))).toEqual([
      'library',
    ]);
  });

  it('looks past a package above that declares no workspaces', async () => {
    const root = await tempRepo({
      ...workspaces,
      'packages/package.json': { name: 'between' },
    });
    expect(await detectKindsAt(join(root, 'packages/service'))).toEqual([
      'service',
    ]);
  });

  it('skips folders with no package.json on the way up', async () => {
    const root = await tempRepo({
      ...workspaces,
      'packages/deep/a/package.json': { name: 'a', private: true },
    });
    expect(await detectKindsAt(join(root, 'packages/deep/a'))).toEqual([]);
  });

  it('never looks above the repo: a manifest outside it is not read', async () => {
    const outer = await tempRepo({
      'package.json': { private: 'yes', workspaces: ['repo'] },
      'repo/.git/HEAD': '',
      'repo/package.json': { name: 'one' },
      'repo/packages/service/package.json': { name: 's', private: true },
    });
    expect(await detectKindsAt(join(outer, 'repo'))).toEqual(['library']);
    expect(await detectKindsAt(join(outer, 'repo/packages/service'))).toEqual(
      [],
    );
  });

  it('defaults to the current directory', async () => {
    expect(await detectKindsAt()).toEqual(['library']);
  });
});
