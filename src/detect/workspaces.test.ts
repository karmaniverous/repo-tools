import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo';
import { resolveWorkspaceDirs } from './workspaces';

const repo = useTempRepos();

describe('resolveWorkspaceDirs', () => {
  it('expands globs to directories holding a package.json, sorted', async () => {
    const root = await repo({
      'packages/b/package.json': {},
      'packages/a/package.json': {},
      'packages/no-manifest/readme.md': '',
    });
    expect(await resolveWorkspaceDirs(root, ['packages/*'])).toEqual([
      'packages/a',
      'packages/b',
    ]);
  });

  it('accepts exact paths, ./ prefixes and trailing slashes', async () => {
    const root = await repo({
      'packages/service/package.json': {},
      'packages/service/client/package.json': {},
    });
    expect(
      await resolveWorkspaceDirs(root, [
        './packages/*/',
        'packages/service/client',
      ]),
    ).toEqual(['packages/service', 'packages/service/client']);
  });

  it('honours ! exclusions', async () => {
    const root = await repo({
      'packages/a/package.json': {},
      'packages/skip/package.json': {},
    });
    expect(
      await resolveWorkspaceDirs(root, ['packages/*', '!packages/skip']),
    ).toEqual(['packages/a']);
    expect(
      await resolveWorkspaceDirs(root, ['packages/*', '!./packages/skip/']),
    ).toEqual(['packages/a']);
  });

  it('never descends into node_modules', async () => {
    const root = await repo({
      'packages/a/package.json': {},
      'packages/a/node_modules/dep/package.json': {},
    });
    expect(await resolveWorkspaceDirs(root, ['packages/**'])).toEqual([
      'packages/a',
    ]);
  });

  it('finds nothing with only exclusions or no patterns', async () => {
    const root = await repo({ 'packages/a/package.json': {} });
    expect(await resolveWorkspaceDirs(root, ['!packages/a'])).toEqual([]);
    expect(await resolveWorkspaceDirs(root, [])).toEqual([]);
  });
});
