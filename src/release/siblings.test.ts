import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { gitRepoOf } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { checkSiblings, siblingProblems } from './siblings.ts';

const repo = useTempRepos();

describe('siblingProblems', () => {
  const core = { name: 'core', version: '0.4.0' };

  it.each([
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
    'devDependencies',
  ])('reads %s', (field) => {
    expect(
      siblingProblems({ name: 'sdk', [field]: { core: '^0.3.0' } }, [core]),
    ).toEqual([
      `${field} has core ^0.3.0, which excludes 0.4.0, the version in this repo: release core first if it isn't out, then raise the range (such as ^0.4.0)`,
    ]);
  });

  it.each([
    ['a range that includes the version', { core: '^0.4.0' }],
    ['a range semver cannot read', { core: 'workspace:*' }],
    ['a package from elsewhere', { other: '^9.0.0' }],
    ['the package itself', { sdk: '^9.0.0' }],
    ['a sibling with no version', { bare: '^9.0.0' }],
  ])('accepts %s', (_name, dependencies) => {
    expect(
      siblingProblems({ name: 'sdk', version: '1.0.0', dependencies }, [
        core,
        { name: 'sdk', version: '1.0.0' },
        { name: 'bare' },
        {},
      ]),
    ).toEqual([]);
  });
});

describe('checkSiblings', () => {
  it('checks a package against the other packages of its repo', async () => {
    const root = await gitRepoOf(repo, {
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/core/package.json': { name: 'core', version: '2.0.0' },
      'packages/sdk/package.json': {
        name: 'sdk',
        dependencies: { core: '^1.0.0' },
      },
    });
    expect(await checkSiblings(join(root, 'packages/sdk'))).toHaveLength(1);
    expect(await checkSiblings(join(root, 'packages/core'))).toEqual([]);
  });
});
