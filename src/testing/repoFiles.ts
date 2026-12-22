/**
 * Test helper: writes a repo's files into a directory. Touches the file
 * system.
 *
 * @module
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** File contents by repo-relative path; objects are written as JSON. */
export type RepoFiles = Record<string, string | object>;

/**
 * Write files under a directory, making the directories they need.
 *
 * @param root - The directory.
 * @param files - The files.
 */
export const writeFiles = async (
  root: string,
  files: RepoFiles,
): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(
      target,
      typeof content === 'string' ? content : JSON.stringify(content),
    );
  }
};
