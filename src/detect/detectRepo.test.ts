import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { detectRepo } from './detectRepo.ts';
import { detectionSchema } from './schema.ts';

const repo = useTempRepos();

describe('detectRepo', () => {
  it('detects the root shape: the root is the one package', async () => {
    const root = await repo({
      'package.json': { name: 'lib', bin: { lib: './dist/cli.js' } },
    });
    expect(await detectRepo(root)).toEqual({
      root,
      shape: 'root',
      packages: [
        {
          dir: '.',
          name: 'lib',
          kinds: ['library'],
          bin: true,
          api: false,
          template: false,
          releases: true,
        },
      ],
    });
  });

  it('detects a private Vite app at the root', async () => {
    const root = await repo({
      'package.json': { name: 'app', private: true },
      'vite.config.ts': '',
    });
    expect((await detectRepo(root)).packages).toEqual([
      {
        dir: '.',
        name: 'app',
        kinds: ['app'],
        bin: false,
        api: true,
        template: false,
        releases: false,
      },
    ]);
  });

  it('detects the workspaces shape with additive kinds per package', async () => {
    const root = await repo({
      'package.json': {
        private: true,
        workspaces: ['packages/*', 'packages/service/client'],
      },
      'packages/core/package.json': { name: 'core' },
      'packages/service/package.json': {
        name: 'svc',
        bin: './dist/cli.js',
      },
      'packages/service/client/package.json': { name: 'client', private: true },
      'packages/service/client/vite.config.mts': '',
      'packages/template/package.json': { name: 'tpl', private: true },
      'packages/template/npmrc': '',
    });
    const detection = await detectRepo(root);
    expect(detectionSchema.parse(detection)).toEqual(detection);
    expect(detection).toEqual({
      root,
      shape: 'workspaces',
      packages: [
        {
          dir: 'packages/core',
          name: 'core',
          kinds: ['library'],
          bin: false,
          api: true,
          template: false,
          releases: true,
        },
        {
          dir: 'packages/service',
          name: 'svc',
          kinds: ['library', 'service'],
          bin: true,
          api: false,
          template: false,
          releases: true,
        },
        {
          dir: 'packages/service/client',
          name: 'client',
          kinds: ['app'],
          bin: false,
          api: true,
          template: false,
          releases: false,
        },
        {
          dir: 'packages/template',
          name: 'tpl',
          kinds: [],
          bin: false,
          api: true,
          template: true,
          releases: false,
        },
      ],
    });
  });

  it('treats an empty workspaces list as the workspaces shape with no packages', async () => {
    const root = await repo({ 'package.json': { workspaces: [] } });
    expect(await detectRepo(root)).toEqual({
      root,
      shape: 'workspaces',
      packages: [],
    });
  });

  it('fails when a workspace package has an invalid package.json', async () => {
    const root = await repo({
      'package.json': { workspaces: ['packages/*'] },
      'packages/bad/package.json': { bin: 42 },
    });
    await expect(detectRepo(root)).rejects.toThrow(
      /packages.bad.package\.json is invalid/,
    );
  });

  it('defaults to the current directory', async () => {
    const detection = await detectRepo();
    expect(detection.root).toBe(process.cwd());
    expect(detection.packages[0]?.name).toBe('@karmaniverous/repo-tools');
  });
});
