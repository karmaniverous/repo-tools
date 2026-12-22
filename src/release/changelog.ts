/**
 * One package's changelog: the git-cliff command that covers its tags and
 * commits, shared by the release-it preset and `repo-tools changelog`, which
 * rewrites `CHANGELOG.md` outside a release. Reads `package.json` and runs
 * `git rev-parse` in the package directory; `writeChangelog` runs git-cliff.
 *
 * @module
 */
import { execFileSync, execSync } from 'node:child_process';
import { basename, join, resolve } from 'node:path';

import { readManifest } from '../detect/manifest.ts';
import { findPackageRoot } from '../sync/packageRoot.ts';
import { githubRepoOf } from '../util/githubRepo.ts';

/** Where a package sits in its repo, and the git-cliff command for it. */
export interface ChangelogPlan {
  /** The repo root, relative to the package directory; `.` when they are the same. */
  root: string;
  /** What comes before the version in the package's tags: `<folder>/`, or nothing in a single-package repo. */
  prefix: string;
  /** The git-cliff command, without a mode or an output. */
  cliff: string;
  /** Whether the package has a `build` script. */
  builds: boolean;
}

/** POSIX form of a path, for shell commands on every OS. */
const posix = (path: string): string => path.split('\\').join('/');

/**
 * Plan a package's changelog.
 *
 * @param dir - The package directory.
 * @param githubRepo - GitHub `owner/repo`; from the package's `repository` when absent.
 * @returns The plan.
 * @throws Error when there is no `package.json`, or no GitHub repository to link to.
 */
export const planChangelog = async (
  dir: string,
  githubRepo?: string,
): Promise<ChangelogPlan> => {
  const manifest = await readManifest(dir);
  const manifestPath = join(dir, 'package.json');
  const repo = githubRepo ?? githubRepoOf(manifest.repository, manifestPath);
  if (repo === undefined)
    throw new Error(
      `${manifestPath}: no GitHub repository; set "repository" or pass githubRepo`,
    );
  // Ask git for the way up and the way down, rather than comparing paths
  // that can differ in spelling (Windows short names, symlinked temp dirs).
  const [cdup = '', below = ''] = execFileSync(
    'git',
    ['rev-parse', '--show-cdup', '--show-prefix'],
    { cwd: dir, encoding: 'utf8' },
  ).split(/\r?\n/);
  const root = cdup.replace(/\/$/, '') || '.';
  const workspace = root !== '.';
  const packagePath = below.replace(/\/$/, '');
  const prefix = workspace ? `${basename(packagePath)}/` : '';
  const config = posix(join(findPackageRoot(import.meta.url), 'cliff.toml'));
  // A folder's own characters match only themselves.
  const tags = `^${prefix.replace(/[^\w/-]/g, '[$&]')}[0-9]`;
  const cliff = [
    'npx git-cliff',
    `--config "${config}"`,
    `--github-repo ${repo}`,
    `--tag-pattern "${tags}"`,
    ...(workspace
      ? [`--repository "${root}"`, `--include-path "${packagePath}/**"`]
      : []),
  ].join(' ');
  return {
    root,
    prefix,
    cliff,
    builds: manifest.scripts?.build !== undefined,
  };
};

/**
 * Rewrite a package's `CHANGELOG.md` from its git history.
 *
 * @param cwd - The package directory; the current directory by default.
 * @throws Error when the changelog can't be planned, or git-cliff fails.
 */
export const writeChangelog = async (cwd = '.'): Promise<void> => {
  const dir = resolve(cwd);
  const { cliff } = await planChangelog(dir);
  execSync(`${cliff} -o CHANGELOG.md`, { cwd: dir, stdio: 'inherit' });
};
