import { describe, expect, it } from 'vitest';

import type { DetectedPackage, Detection } from '../detect/schema.ts';
import { foldersFor, packageFoldersFor } from './folders.ts';

const pkg = (
  kinds: DetectedPackage['kinds'],
  template = false,
): DetectedPackage => ({ dir: 'p', kinds, bin: false, template });

const detection = (
  shape: Detection['shape'],
  packages: DetectedPackage[],
): Detection => ({ root: '/r', shape, packages });

describe('foldersFor', () => {
  it('gives a root library base, root, library and root-library', () => {
    expect(foldersFor(detection('root', [pkg(['library'])]))).toEqual([
      'base',
      'root',
      'library',
      'root-library',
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
      'workspaces-library',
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
      ['package', 'package-library'],
    ],
    ['a private package', {}, ['package']],
    ['the root package', { dir: '.', kinds: ['library'] }, []],
    ['a template package', { kinds: ['library'], template: true }, []],
  ])('gives %s its folders', (_name, overrides, expected) => {
    expect(packageFoldersFor({ ...pkg([]), ...overrides })).toEqual(expected);
  });
});
