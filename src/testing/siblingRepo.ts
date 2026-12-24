/**
 * Test helper: a repo of two workspace packages, `core` and `sdk`, with a
 * registry that has `core` 1.0.0 alone. Touches the file system and spawns
 * Node; cleaned up after each test.
 *
 * @module
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { gitRepoOf } from './gitRepo.ts';
import { registryToken, usePrivateRegistry } from './registry.ts';
import { writeFiles } from './repoFiles.ts';
import { useTempRepos } from './tempRepo.ts';

/**
 * Register cleanup for the calling test file and return a function that
 * makes a repo.
 *
 * @returns A function that takes what `core`, `sdk` and the root's scripts are to be, and resolves to the root, `sdk`'s directory and a way to read a file there.
 */
export const useSiblingRepos = () => {
  const repo = useTempRepos();
  const serve = usePrivateRegistry();
  return async (
    core: object,
    sdk: object,
    scripts: Record<string, string> = {},
  ) => {
    const root = await gitRepoOf(repo, {
      'package.json': { private: true, workspaces: ['packages/*'], scripts },
      'packages/core/package.json': { name: 'core', ...core },
      'packages/sdk/package.json': { name: 'sdk', version: '1.0.0', ...sdk },
      'core.tgz': 'not opened',
    });
    const host = await serve(join(root, 'core.tgz'), 'core');
    await writeFiles(root, {
      '.npmrc': `registry=http://${host}/\n//${host}/:_authToken=${registryToken}\n`,
      // As `npm install` leaves it when the ranges take their siblings.
      'package-lock.json': { lockfileVersion: 3, packages: {} },
    });
    const dir = join(root, 'packages/sdk');
    const read = (file: string) => readFile(join(dir, file), 'utf8');
    return { root, dir, read };
  };
};
