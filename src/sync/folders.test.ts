import { describe, expect, it } from 'vitest';

import type { DetectedPackage, Detection } from '../detect/schema.ts';
import { foldersFor } from './folders.ts';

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
    ).toEqual(['base', 'workspaces', 'library', 'service', 'app']);
  });

  it('takes no kinds from a template package', () => {
    expect(
      foldersFor(detection('workspaces', [pkg(['library'], true), pkg([])])),
    ).toEqual(['base', 'workspaces']);
  });
});
