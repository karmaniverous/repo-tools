/**
 * Where a directory sits in its git repo, as git spells it. Spawns git.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';

/** A directory's place in its repo. */
export interface GitPlace {
  /** The repo root, relative to the directory; `.` when they are the same. */
  root: string;
  /** The directory, relative to the repo root; empty at the root. */
  path: string;
}

/**
 * Ask git for the way up and the way down, rather than comparing paths that
 * can differ in spelling (Windows short names, symlinked temp dirs).
 *
 * @param dir - The directory.
 * @returns Its place.
 * @throws Error when it is not in a git repo.
 */
export const gitPlace = (dir: string): GitPlace => {
  const [cdup = '', below = ''] = execFileSync(
    'git',
    ['rev-parse', '--show-cdup', '--show-prefix'],
    { cwd: dir, encoding: 'utf8' },
  ).split(/\r?\n/);
  return {
    root: cdup.replace(/\/$/, '') || '.',
    path: below.replace(/\/$/, ''),
  };
};
