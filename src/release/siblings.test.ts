import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { gitRepoOf } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import {
  checkSiblings,
  missingSiblings,
  raisedRange,
  siblingProblems,
} from './siblings.ts';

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
      `${field} has core ^0.3.0, which excludes 0.4.0, the version in this repo: release core first if it isn't out, then run \`npx --no repo-tools check-siblings --fix\` in this folder`,
    ]);
  });

  // npm installs a prerelease for `*`; for any other range it asks semver.
  it.each([
    ['*', 0],
    [' * ', 0],
    ['', 0],
    ['^0.5.0-0', 0],
    ['>=0.0.0', 1],
    ['^0.5.0', 1],
  ])('with %j for a prerelease, finds %i problems', (range, count) => {
    expect(
      siblingProblems({ name: 'sdk', dependencies: { core: range } }, [
        { name: 'core', version: '0.5.0-1' },
      ]),
    ).toHaveLength(count);
  });

  it.each([
    ['a range that includes the version', { core: '^0.4.0' }],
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

  const noRange =
    'not a version range, so it may not give the core in this repo';

  it.each([
    ['file:../core', 'a path only this repo can resolve'],
    ['latest', noRange],
    ['workspace:*', noRange],
  ])('refuses %s, which is %s', (range, why) => {
    expect(
      siblingProblems({ name: 'sdk', dependencies: { core: range } }, [core]),
    ).toEqual([
      `dependencies has core ${range}, which is ${why}; use a range (such as ^0.4.0)`,
    ]);
  });

  it.each([
    [
      0,
      'a path in a devDependency',
      { devDependencies: { core: 'file:../core' } },
    ],
    [
      0,
      'a path in a private package',
      { private: true, dependencies: { core: 'file:../core' } },
    ],
    [1, 'a tag in a devDependency', { devDependencies: { core: 'latest' } }],
  ])('finds %i problems in %s', (count, _name, manifest) => {
    expect(siblingProblems({ name: 'sdk', ...manifest }, [core])).toHaveLength(
      count,
    );
  });

  it('suggests no range for a sibling with no version', () => {
    expect(
      siblingProblems({ name: 'sdk', dependencies: { bare: 'file:../bare' } }, [
        { name: 'bare' },
      ]),
    ).toEqual([
      'dependencies has bare file:../bare, which is a path only this repo can resolve; use a range',
    ]);
  });

  it('leaves a range that --fix cannot raise to a person', () => {
    expect(
      siblingProblems({ name: 'sdk', dependencies: { core: '^1.0.0' } }, [
        core,
      ]),
    ).toEqual([
      "dependencies has core ^1.0.0, which excludes 0.4.0, the version in this repo: release core first if it isn't out, then change the range by hand (such as ^0.4.0)",
    ]);
  });
});

describe('raisedRange', () => {
  it.each([
    ['^0.9.0', '0.10.0', '^0.10.0'],
    ['~0.9.0', '0.10.0', '~0.10.0'],
    ['0.9.0', '0.10.0', '0.10.0'],
    [' ^0.9 ', '0.10.0', '^0.10.0'],
    ['^0.1.0-4', '0.2.0-0', '^0.2.0-0'],
    // Inside the range by number, but npm takes no prerelease for it.
    ['^0.5.0', '0.5.1-0', '^0.5.1-0'],
  ])('raises %j to take %s', (range, version, raised) => {
    expect(raisedRange(range, version)).toBe(raised);
  });

  it.each([
    ['one that takes it already', '^0.9.0', '0.9.5'],
    ['one for a newer version', '^2.0.0', '1.4.0'],
    ['one for the release of a prerelease', '^0.5.0', '0.5.0-1'],
    ['one of several parts', '^0.8.0 || ^0.9.0', '0.10.0'],
    ['one of several parts, unspaced', '^0.8.0||^0.9.0', '0.10.0'],
    ['one with an upper limit', '>=0.8.0 <0.10.0', '0.10.0'],
    ['a partial version', '0.9', '0.10.0'],
    ['any version', '*', '0.5.0-1'],
    ['no range at all', '^1x.0', '1.0.0'],
    ['a sibling whose version is not one', '^0.9.0', '0.10'],
  ])('leaves %s: %j for %s', (_name, range, version) => {
    expect(raisedRange(range, version)).toBeUndefined();
  });
});

describe('missingSiblings', () => {
  it('names a required sibling the package does not list, or the repo does not have', () => {
    expect(
      missingSiblings(
        { name: 'svc', peerDependencies: { core: '^1.0.0' } },
        [{ name: 'core' }, { name: 'sdk' }, { name: 'svc' }],
        ['core', 'sdk', 'typo'],
      ),
    ).toEqual([
      'package.json does not list sdk, which this package requires',
      'typo is required, but no workspace package here has that name',
    ]);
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
    expect(
      await checkSiblings(join(root, 'packages/core'), ['sdk']),
    ).toHaveLength(1);
  });
});
