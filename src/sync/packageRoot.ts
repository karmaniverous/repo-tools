/**
 * Finds the installed `repo-tools` package's root, so its `templates/`
 * folder is found from source, from a bundle in `dist/`, or from
 * `node_modules`; reads the file system.
 *
 * @module
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageName = '@karmaniverous/repo-tools';

const isPackageRoot = (dir: string): boolean => {
  const manifest = join(dir, 'package.json');
  if (!existsSync(manifest)) return false;
  const { name } = JSON.parse(readFileSync(manifest, 'utf8')) as {
    name?: unknown;
  };
  return name === packageName;
};

/**
 * The nearest directory at or above `from` that holds the `repo-tools`
 * `package.json`.
 *
 * @param from - A file URL inside the package; defaults to this module's.
 * @returns The package root.
 * @throws Error when no such directory exists.
 */
export const findPackageRoot = (from: string = import.meta.url): string => {
  let dir = dirname(fileURLToPath(from));
  for (;;) {
    if (isPackageRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir)
      throw new Error(`no ${packageName} package.json above ${from}`);
    dir = parent;
  }
};
