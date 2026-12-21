/**
 * Finds the kinds of the package in a directory, for a config factory given
 * no `kinds`: a workspaces root has every package's kinds, a workspace
 * package its own, any other package its own as a single-package repo.
 * Reads `package.json` files up the tree.
 *
 * @module
 */
import { access } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { detectRepo } from './detectRepo.ts';
import { readManifest, workspacePatterns } from './manifest.ts';
import { type Detection, type Kind, kindSchema } from './schema.ts';

/** The kinds of every package in a detection, without repeats, in the order `library`, `service`, `app`. */
const kindsOf = (packages: Detection['packages']): Kind[] =>
  kindSchema.options.filter((kind) =>
    packages.some((p) => !p.template && p.kinds.includes(kind)),
  );

const exists = async (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false,
  );

/** Whether a directory's `package.json` exists and declares `workspaces`. */
const declaresWorkspaces = async (dir: string): Promise<boolean> =>
  (await exists(join(dir, 'package.json'))) &&
  workspacePatterns(await readManifest(dir)) !== undefined;

/**
 * The nearest ancestor of `dir` whose `package.json` declares `workspaces`,
 * looking no higher than the repo: the walk stops at the first directory
 * holding `.git`, so a file outside the repo is never read. A folder with no
 * `.git` above it (not yet a repo) is walked to the filesystem root. The
 * boundary is the first `.git` on disk, not git's own view (`GIT_DIR`).
 */
const workspacesRootAbove = async (
  dir: string,
): Promise<string | undefined> => {
  if (await exists(join(dir, '.git'))) return undefined;
  for (let up = dirname(dir); ; up = dirname(up)) {
    if (await declaresWorkspaces(up)) return up;
    if (up === dirname(up) || (await exists(join(up, '.git'))))
      return undefined;
  }
};

/**
 * The kinds of the package in `dir`, by Detection.
 *
 * @param dir - The package directory; the current directory by default.
 * @returns Its kinds: at a workspaces root, every non-template package's.
 * @throws Error when `dir` has no valid `package.json`, or when a
 * `package.json` that detection reads is invalid: one above `dir` (up to the
 * first `.git`, or the filesystem root without one) or a workspace package's.
 */
export const detectKindsAt = async (dir = '.'): Promise<Kind[]> => {
  const here = resolve(dir);
  const detection = await detectRepo(here);
  if (detection.shape === 'workspaces') return kindsOf(detection.packages);
  const root = await workspacesRootAbove(here);
  if (root !== undefined) {
    const rel = relative(root, here).split(sep).join('/');
    const own = (await detectRepo(root)).packages.find((p) => p.dir === rel);
    if (own) return kindsOf([own]);
  }
  return kindsOf(detection.packages);
};
