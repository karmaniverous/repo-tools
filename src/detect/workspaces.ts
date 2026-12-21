/**
 * Expands npm workspace patterns into package directories (each holding a
 * `package.json`), applying `!` exclusions in order as npm does; reads the
 * file system.
 *
 * @module
 */
import { posix } from 'node:path';

import { glob } from 'tinyglobby';

/** The directories under `root` whose `package.json` one pattern matches. */
const matchDirs = async (root: string, pattern: string): Promise<string[]> =>
  (
    await glob(`${pattern}/package.json`, {
      cwd: root,
      ignore: ['**/node_modules/**'],
    })
  ).map((path) => posix.dirname(path));

/**
 * Resolve workspace patterns to package directories, with npm's semantics:
 * patterns apply in order, so a `!` pattern removes what earlier patterns
 * matched and a later pattern can add it back; `\` separators count as `/`.
 *
 * @param root - The repo root.
 * @param patterns - The root manifest's workspace patterns.
 * @returns Directories relative to `root`, with `/` separators (`.` for the
 * root itself), sorted.
 */
export const resolveWorkspaceDirs = async (
  root: string,
  patterns: string[],
): Promise<string[]> => {
  const dirs = new Set<string>();
  for (const raw of patterns) {
    const pattern = raw.replaceAll('\\', '/');
    const exclude = pattern.startsWith('!');
    for (const dir of await matchDirs(
      root,
      exclude ? pattern.slice(1) : pattern,
    ))
      if (exclude) dirs.delete(dir);
      else dirs.add(dir);
  }
  return [...dirs].sort((a, b) => a.localeCompare(b));
};
