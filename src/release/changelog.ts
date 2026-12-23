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
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

import { z } from 'zod';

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
  /** The absolute path of the git-cliff config, with `/` separators. */
  config: string;
  /** What the next release's notes cover, as a git-cliff argument: everything since the previous regular release, prereleases included; empty before the first. */
  range: string;
  /** Whether the package has a `build` script. */
  builds: boolean;
}

/** What a package's changelog can set for itself. */
export interface ChangelogSettings {
  /** GitHub `owner/repo` to link to; from the package's `repository` by default. */
  githubRepo?: string;
  /** A git-cliff config file, relative to the package directory; the shared `cliff.toml` by default. */
  config?: string;
}

/** The absolute path of the git-cliff config; git-cliff itself only warns when there is none, and uses another. */
const configPath = (dir: string, config?: string): string => {
  if (config === undefined)
    return join(findPackageRoot(import.meta.url), 'cliff.toml');
  const path = resolve(dir, config);
  if (!existsSync(path)) throw new Error(`No git-cliff config at ${path}`);
  return path;
};

/** POSIX form of a path, for shell commands on every OS. */
const posix = (path: string): string => path.split('\\').join('/');

/**
 * Plan a package's changelog.
 *
 * @param dir - The package directory.
 * @param settings - The GitHub repo and the git-cliff config.
 * @returns The plan.
 * @throws Error when there is no `package.json`, no GitHub repository to link to, or no config file at the path given.
 */
export const planChangelog = async (
  dir: string,
  { githubRepo, config: given }: ChangelogSettings = {},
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
  const config = posix(configPath(dir, given));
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
    config,
    range: previous === undefined ? '' : `"${previous}..HEAD"`,
    builds: manifest.scripts?.build !== undefined,
  };
};

/** Options for {@link writeChangelog}. */
export interface ChangelogOptions extends ChangelogSettings {
  /** The package directory; the current directory by default. */
  cwd?: string;
  /** The tag about to be made: what is not in a release yet is listed under it. */
  tag?: string;
}

/** What a git host adds to a release, under a key per host (`github`, …). */
const hostSchema = z.looseObject({ contributors: z.array(z.unknown()) });

/** What git-cliff renders, newest release first. */
const contextSchema = z.array(
  z.looseObject({ version: z.string().nullable() }),
);

/**
 * git-cliff's context with the release `tag` in it. git-cliff leaves out a
 * release with no commit, and this one's own commit isn't made yet, so it is
 * added, empty, for the config to print as it prints any other.
 */
const withRelease = (context: string, tag: string): string => {
  const releases = contextSchema.parse(JSON.parse(context));
  if (releases.length === 0 || releases.some((r) => r.version === tag))
    return context;
  const [previous] = releases;
  const hosts = Object.entries(previous)
    .filter(([, value]) => hostSchema.safeParse(value).success)
    .map(([key]) => [key, { contributors: [] }] as const);
  const release = {
    ...previous,
    ...Object.fromEntries(hosts),
    version: tag,
    message: null,
    commit_id: null,
    commit_range: null,
    commits: [],
    statistics: null,
    submodule_commits: {},
    timestamp: Math.floor(Date.now() / 1000),
    previous,
  };
  return JSON.stringify([release, ...releases]);
};

/**
 * Rewrite a package's `CHANGELOG.md` from its git history.
 *
 * @param options - The package directory, the tag of a release in progress, the GitHub repo and the git-cliff config.
 * @throws Error when the changelog can't be planned, or git-cliff fails.
 */
export const writeChangelog = async ({
  cwd = '.',
  tag,
  ...settings
}: ChangelogOptions = {}): Promise<void> => {
  const dir = resolve(cwd);
  const { cliff } = await planChangelog(dir, settings);
  const run = (args: string, input = '') =>
    execSync(`${cliff} ${args}`, {
      cwd: dir,
      encoding: 'utf8',
      input,
      // The context holds every commit of the package's history.
      maxBuffer: Infinity,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
  if (tag === undefined) run('-o CHANGELOG.md');
  else
    run(
      '--from-context - -o CHANGELOG.md',
      withRelease(run(`--tag "${tag}" --context`), tag),
    );
};
