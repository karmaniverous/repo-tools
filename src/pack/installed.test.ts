import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import {
  installedCompanions,
  installedDir,
  installedVersion,
} from './installed.ts';

const repo = useTempRepos();

const installed = (version: string) => ({ name: 'x', version });

const fixture = () =>
  repo({
    'node_modules/a/package.json': installed('1.2.0'),
    'node_modules/@types/node/package.json': installed('24.0.0'),
    'packages/p/node_modules/a/package.json': installed('2.0.0'),
    'packages/p/package.json': { name: 'p' },
  });

describe('installedDir and installedVersion', () => {
  it('find the nearest install at or above the directory, as Node does', async () => {
    const root = await fixture();
    const pkg = join(root, 'packages', 'p');
    expect(installedDir('a', pkg)).toBe(join(pkg, 'node_modules', 'a'));
    expect(await installedVersion('a', pkg)).toBe('2.0.0');
    expect(await installedVersion('a', root)).toBe('1.2.0');
    expect(await installedVersion('@types/node', pkg)).toBe('24.0.0');
  });

  it('find nothing when no node_modules up the tree has the package', async () => {
    const root = await fixture();
    expect(installedDir('not-installed-anywhere', root)).toBeUndefined();
    expect(
      await installedVersion('not-installed-anywhere', root),
    ).toBeUndefined();
  });
});

describe('installedCompanions', () => {
  it("names each installed peer and Node's types at their installed versions", async () => {
    const root = await fixture();
    expect(
      await installedCompanions(
        { peerDependencies: { a: '^1', 'not-installed-anywhere': '*' } },
        root,
      ),
    ).toEqual({ required: ['a@1.2.0', '@types/node@24.0.0'], optional: [] });
  });

  it("adds Node's types only once, and not when the package depends on them", async () => {
    const root = await fixture();
    expect(
      await installedCompanions(
        { peerDependencies: { '@types/node': '*' } },
        root,
      ),
    ).toEqual({ required: ['@types/node@24.0.0'], optional: [] });
    expect(
      await installedCompanions({ dependencies: { '@types/node': '*' } }, root),
    ).toEqual({ required: [], optional: [] });
  });

  it('sets optional peers apart', async () => {
    const root = await fixture();
    expect(
      await installedCompanions(
        {
          dependencies: { '@types/node': '*' },
          peerDependencies: { a: '^1', '@types/node': '*' },
          peerDependenciesMeta: { a: { optional: true }, '@types/node': {} },
        },
        root,
      ),
    ).toEqual({ required: ['@types/node@24.0.0'], optional: ['a@1.2.0'] });
  });
});
