/**
 * Test helper: a throwaway git repo of files, and a way to run git in it
 * with an identity, which CI runners lack. Touches the file system.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';

import type { RepoFiles } from './tempRepo.ts';

/**
 * Run git in `cwd` as a test author.
 *
 * @param cwd - The directory.
 * @param args - git's arguments.
 */
export const git = (cwd: string, ...args: string[]): void => {
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
    { cwd, stdio: 'ignore' },
  );
};

/**
 * Write a repo of files and initialize git in it.
 *
 * @param tempRepo - The calling test's `useTempRepos()`.
 * @param files - The files.
 * @returns The repo's root.
 */
export const gitRepoOf = async (
  tempRepo: (files: RepoFiles) => Promise<string>,
  files: RepoFiles,
): Promise<string> => {
  const root = await tempRepo(files);
  git(root, 'init', '--quiet');
  return root;
};
