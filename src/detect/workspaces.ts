/**
 * Expands npm workspace patterns into package directories (each holding a
 * `package.json`), honouring `!` exclusions; reads the file system.
 *
 * @module
 */
import { glob } from 'tinyglobby';

const trimSlashes = (pattern: string): string =>
  pattern.replace(/^\.\//, '').replace(/\/+$/, '');

/**
 * Resolve workspace patterns to package directories.
 *
 * @param root - The repo root.
 * @param patterns - The root manifest's workspace patterns.
 * @returns Directories relative to `root`, with `/` separators, sorted.
 */
export const resolveWorkspaceDirs = async (
  root: string,
  patterns: string[],
): Promise<string[]> => {
  const include = patterns
    .filter((p) => !p.startsWith('!'))
    .map((p) => `${trimSlashes(p)}/package.json`);
  const exclude = patterns
    .filter((p) => p.startsWith('!'))
    .map((p) => trimSlashes(p.slice(1)));
  if (include.length === 0) return [];
  const manifests = await glob(include, {
    cwd: root,
    ignore: [
      '**/node_modules/**',
      ...exclude.flatMap((p) => [p, `${p}/package.json`]),
    ],
  });
  return manifests
    .map((path) => path.slice(0, -'/package.json'.length))
    .sort((a, b) => a.localeCompare(b));
};
