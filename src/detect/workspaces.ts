/**
 * Expands npm workspace patterns into package directories (each holding a
 * `package.json`), honouring `!` exclusions; reads the file system.
 *
 * @module
 */
import { glob } from 'tinyglobby';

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
  const manifestsOf = (p: string) => `${p}/package.json`;
  const manifests = await glob(
    patterns.filter((p) => !p.startsWith('!')).map(manifestsOf),
    {
      cwd: root,
      ignore: [
        '**/node_modules/**',
        ...patterns
          .filter((p) => p.startsWith('!'))
          .map((p) => manifestsOf(p.slice(1))),
      ],
    },
  );
  return manifests
    .map((path) => path.slice(0, -'/package.json'.length))
    .sort((a, b) => a.localeCompare(b));
};
