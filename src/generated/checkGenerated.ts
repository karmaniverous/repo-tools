/**
 * Runs a repo's `generate` script and reports the files it changed, so that a
 * generated file is never behind what it is made from. Spawns npm and git;
 * leaves the new files in place, and the repo's git index alone.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { npmOutput } from '../util/npm.ts';

/**
 * Run `npm run generate` and compare the repo's files before and after:
 * those git tracks and those it would, so not what `.gitignore` names.
 *
 * @param dir - The repo's root.
 * @returns The files that changed, from the root; none when all were current.
 * @throws Error when there is no `generate` script, it fails, or git does.
 */
export const checkGenerated = async (dir: string): Promise<string[]> => {
  const scratch = await mkdtemp(join(tmpdir(), 'repo-tools-generated-'));
  const index = join(scratch, 'index');
  const git = (args: readonly string[], env = {}) =>
    execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, ...env },
      // `add` warns about line endings; an error is in what is thrown.
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  /** The files as they are now, as a git tree. */
  const snapshot = () => {
    const env = { GIT_INDEX_FILE: index };
    git(['add', '--all', ':/'], env);
    return git(['write-tree'], env).trim();
  };
  try {
    const own = resolve(dir, git(['rev-parse', '--git-path', 'index']).trim());
    // Starting from the repo's own index saves reading every file again.
    if (existsSync(own)) await copyFile(own, index);
    const before = snapshot();
    npmOutput(['run', 'generate'], dir);
    return git(['diff', '--name-only', '-z', before, snapshot()])
      .split('\0')
      .filter((file) => file !== '');
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
};
