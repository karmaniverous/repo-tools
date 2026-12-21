import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { findPackageRoot } from './packageRoot.ts';

const repo = useTempRepos();

describe('findPackageRoot', () => {
  it('finds the repo-tools package from this module', () => {
    expect(findPackageRoot()).toBe(process.cwd());
  });

  it('walks past other packages to the repo-tools one', async () => {
    const root = await repo({
      'package.json': { name: '@karmaniverous/repo-tools' },
      'dist/cli/x/package.json': { name: 'other' },
      'dist/cli/x/index.js': '',
    });
    expect(
      findPackageRoot(pathToFileURL(join(root, 'dist/cli/x/index.js')).href),
    ).toBe(root);
  });

  it('fails when no repo-tools package is above', async () => {
    const root = await repo({ 'a.js': '' });
    const from = pathToFileURL(join(root, 'a.js')).href;
    expect(() => findPackageRoot(from)).toThrow(
      `no @karmaniverous/repo-tools package.json above ${from}`,
    );
  });
});
