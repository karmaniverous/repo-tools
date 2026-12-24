import { describe, expect, it } from 'vitest';

import type { DetectedPackage, Detection } from '../detect/schema.ts';
import { foldersFor, packageFoldersFor } from './folders.ts';

const pkg = (
  kinds: DetectedPackage['kinds'],
  template = false,
): DetectedPackage => ({
  dir: 'p',
  kinds,
  bin: false,
  api: true,
  template,
  releases: !template && kinds.includes('library'),
});

const detection = (
  shape: Detection['shape'],
  packages: DetectedPackage[],
): Detection => ({ root: '/r', shape, packages });

describe('foldersFor', () => {
  it('gives a root library base, root, library, api and root’s own', () => {
    expect(foldersFor(detection('root', [pkg(['library'])]))).toEqual([
      'base',
      'root',
      'library',
      'api',
      'release',
      'root-library',
      'root-release',
      'root-api',
    ]);
  });

  it('gives a published package that is only a command no api folder', () => {
    const command = { ...pkg(['library']), bin: true, api: false };
    expect(foldersFor(detection('root', [command]))).toEqual([
      'base',
      'root',
      'library',
      'release',
      'root-library',
      'root-release',
    ]);
    // An API documents nothing in a package that isn't published.
    expect(foldersFor(detection('workspaces', [command, pkg([])]))).toEqual([
      'base',
      'workspaces',
      'library',
      'release',
      'workspaces-library',
    ]);
  });

  it('gives a private root package neither library folder', () => {
    expect(foldersFor(detection('root', [pkg([])]))).toEqual(['base', 'root']);
  });

  it('gives a workspaces repo every kind its packages have, in fixed order', () => {
    expect(
      foldersFor(
        detection('workspaces', [pkg(['app']), pkg(['library', 'service'])]),
      ),
    ).toEqual([
      'base',
      'workspaces',
      'library',
      'service',
      'app',
      'api',
      'release',
      'workspaces-library',
      'workspaces-api',
    ]);
  });

  it('gives a private root package what it needs to release, when it does', () => {
    const app = { ...pkg(['app']), releases: true };
    expect(foldersFor(detection('root', [app]))).toEqual([
      'base',
      'root',
      'app',
      'release',
      'root-release',
      'root-app',
    ]);
    expect(foldersFor(detection('root', [pkg(['app'])]))).toEqual([
      'base',
      'root',
      'app',
      'root-app',
    ]);
  });

  it('leaves how a private workspace package releases to its repo', () => {
    const service = { ...pkg(['service']), releases: true };
    expect(foldersFor(detection('workspaces', [service]))).toEqual([
      'base',
      'workspaces',
      'service',
    ]);
  });

  it('takes no kinds from a template package', () => {
    expect(
      foldersFor(detection('workspaces', [pkg(['library'], true), pkg([])])),
    ).toEqual(['base', 'workspaces']);
  });
});

describe('packageFoldersFor', () => {
  it.each<[string, Partial<DetectedPackage>, string[]]>([
    [
      'a published package',
      { kinds: ['library'] },
      ['package', 'package-library', 'package-api'],
    ],
    [
      'a published package that is only a command',
      { kinds: ['library'], api: false },
      ['package', 'package-library'],
    ],
    ['a private package', {}, ['package']],
    ['the root package', { dir: '.', kinds: ['library'] }, []],
    ['a template package', { kinds: ['library'], template: true }, []],
  ])('gives %s its folders', (_name, overrides, expected) => {
    expect(packageFoldersFor({ ...pkg([]), ...overrides })).toEqual(expected);
  });
});
