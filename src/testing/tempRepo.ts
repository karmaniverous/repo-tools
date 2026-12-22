/**
 * Test helper: writes throwaway repos of files into fresh temp directories
 * and removes them after each test; touches the file system.
 *
 * @module
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach } from 'vitest';

import { type RepoFiles, writeFiles } from './repoFiles.ts';

export type { RepoFiles };

/**
 * Register cleanup for the calling test file and return a function that
 * writes `files` into a new temp directory.
 *
 * @returns A function that writes a repo and resolves to its root.
 */
export const useTempRepos = (): ((files: RepoFiles) => Promise<string>) => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(
      roots.splice(0).map((r) => rm(r, { recursive: true, force: true })),
    );
  });
  return async (files) => {
    const root = await mkdtemp(join(tmpdir(), 'repo-tools-'));
    roots.push(root);
    await writeFiles(root, files);
    return root;
  };
};
