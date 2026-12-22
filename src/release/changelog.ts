/**
 * One package's changelog: the git-cliff command that covers its tags and
 * commits, shared by the release-it preset and `repo-tools changelog`, which
 * rewrites `CHANGELOG.md` outside a release. A prerelease has no section of
 * its own once a regular release follows it: that release covers it. Reads
 * `package.json` and runs git in the package directory; `writeChangelog`
 * runs git-cliff.
 *
 * @module
 */
import { execSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import { readManifest } from '../detect/manifest.ts';
import { findPackageRoot } from '../sync/packageRoot.ts';
import { githubRepoOf } from '../util/githubRepo.ts';
import { gitPlace } from '../util/gitPlace.ts';
import { prereleaseTags, previousRegularTag } from './previousTag.ts';

/** Where a package sits in its repo, and the git-cliff command for it. */
export interface ChangelogPlan {
  /** The repo root, relative to the package directory; `.` when they are the same. */
  root: string;
  /** What comes before the version in the package's tags: `<folder>/`, or nothing in a single-package repo. */
  prefix: string;
  /** The git-cliff command, without a mode or an output. */
  cliff: string;
  /** What the next release's notes cover, as a git-cliff argument: everything since the previous regular release, prereleases included; empty before the first. */
  range: string;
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
  const { root, path: packagePath } = gitPlace(dir);
  const workspace = root !== '.';
  const prefix = workspace ? `${basename(packagePath)}/` : '';
  const config = posix(join(findPackageRoot(import.meta.url), 'cliff.toml'));
  // A folder's own characters match only themselves.
  const tags = `^${prefix.replace(/[^\w/-]/g, '[$&]')}[0-9]`;
  const cliff = [
    'npx git-cliff',
    `--config "${config}"`,
    `--github-repo ${repo}`,
    `--tag-pattern "${tags}"`,
    `--ignore-tags "${prereleaseTags}"`,
    ...(workspace
      ? [`--repository "${root}"`, `--include-path "${packagePath}/**"`]
      : []),
  ].join(' ');
  const previous = previousRegularTag(dir, prefix);
  return {
    root,
    prefix,
    cliff,
    range: previous === undefined ? '' : `"${previous}..HEAD"`,
    builds: manifest.scripts?.build !== undefined,
  };
};

/** Options for {@link writeChangelog}. */
export interface ChangelogOptions {
  /** The package directory; the current directory by default. */
  cwd?: string;
  /** The tag about to be made: what is not in a release yet is listed under it. */
  tag?: string;
  /** GitHub `owner/repo` to link to; from the package's `repository` by default. */
  githubRepo?: string;
}

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Rewrite a package's `CHANGELOG.md` from its git history.
 *
 * @param options - The package directory, the tag of a release in progress and the GitHub repo.
 * @throws Error when the changelog can't be planned, or git-cliff fails.
 */
export const writeChangelog = async ({
  cwd = '.',
  tag,
  githubRepo,
}: ChangelogOptions = {}): Promise<void> => {
  const dir = resolve(cwd);
  const { cliff, prefix } = await planChangelog(dir, githubRepo);
  const path = join(dir, 'CHANGELOG.md');
  const write = (...args: string[]) => {
    execSync([cliff, ...args, '-o CHANGELOG.md'].join(' '), {
      cwd: dir,
      stdio: 'inherit',
    });
    return readFile(path, 'utf8');
  };
  if (tag === undefined) {
    await write();
    return;
  }
  const heading = `## [${tag.slice(prefix.length)}] - `;
  if ((await write(`--tag "${tag}"`)).includes(heading)) return;
  // git-cliff leaves out a release with no commit, and this one's own commit
  // isn't made yet. Given that commit, it writes the section, but untagged.
  const text = await write('--with-commit "chore: release v0"');
  await writeFile(
    path,
    text.replace('## [unreleased]', `${heading}${isoDate(new Date())}`),
  );
};
