/**
 * `createReleaseItConfig`: release-it for one package. A single-package repo
 * tags `x.y.z`; a workspace package tags `<folder>/x.y.z` and its changelog
 * covers only its own folder. git-cliff writes `CHANGELOG.md` and the
 * GitHub release notes with the shared `cliff.toml`; `after:init` runs the
 * repo's `verify`; a `library` publishes to npm. Reads `package.json` and
 * runs `git rev-parse` in the package directory.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { basename, join, resolve } from 'node:path';

import type { Config } from 'release-it';
import { z } from 'zod';

import { readManifest } from '../detect/manifest.ts';
import { findPackageRoot } from '../sync/packageRoot.ts';
import { parseOrThrow } from '../util/parseOrThrow.ts';
import { kindsSchema, resolveKinds } from './kinds.ts';

const sectionSchema = z.record(z.string(), z.unknown());

/** Options for {@link createReleaseItConfig}. */
export const releaseItOptionsSchema = z.strictObject({
  /** The package's kinds; a `library` publishes to npm. Detected from the package at `cwd` when absent. */
  kinds: kindsSchema,
  /** The branch a release must run from. */
  branch: z.string().min(1).default('main'),
  /** GitHub `owner/repo`, for git-cliff's links; from the package's `repository` by default. */
  githubRepo: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/, 'owner/repo')
    .optional(),
  /** The package directory, which must be the one release-it runs in: the hooks' paths and git-cliff's `--repository` are relative to it. The current directory by default. */
  cwd: z.string().optional(),
  /** Merged over the generated config, section by section (`git`, `github`, `npm`, `hooks`); a hook given here replaces the generated one. */
  overrides: z
    .object({
      git: sectionSchema.optional(),
      github: sectionSchema.optional(),
      npm: sectionSchema.optional(),
      hooks: sectionSchema.optional(),
    })
    .default({}),
});

/** Options for {@link createReleaseItConfig}, as written. */
export type ReleaseItOptions = z.input<typeof releaseItOptionsSchema>;

const manifestSchema = z.object({
  repository: z.union([z.string(), z.object({ url: z.string() })]).optional(),
});

/** GitHub `owner/repo` from a `repository` field. */
const githubRepoOf = (repository: unknown, where: string): string => {
  const { repository: field } = parseOrThrow(
    manifestSchema,
    { repository },
    where,
  );
  const url = typeof field === 'string' ? field : field?.url;
  const match = url?.match(
    /github(?:\.com)?[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?$/,
  );
  if (!match?.[1] || !match[2])
    throw new Error(
      `${where}: no GitHub repository; set "repository" or pass githubRepo`,
    );
  return `${match[1]}/${match[2]}`;
};

/** POSIX form of a path, for shell commands on every OS. */
const posix = (path: string): string => path.split('\\').join('/');

/**
 * Build a package's release-it config.
 *
 * @param options - Kinds, release branch, GitHub repo, package directory and overrides.
 * @returns The release-it config.
 * @throws Error on an unknown option, no `package.json`, or no GitHub repository to link to.
 *
 * @example
 * ```ts
 * export default createReleaseItConfig({ branch: 'dev' });
 * ```
 */
export const createReleaseItConfig = async (
  options: ReleaseItOptions = {},
): Promise<Config> => {
  const { branch, cwd, overrides, ...given } = parseOrThrow(
    releaseItOptionsSchema,
    options,
    'createReleaseItConfig',
  );
  const dir = resolve(cwd ?? process.cwd());
  const kinds = await resolveKinds(given.kinds, 'createReleaseItConfig', dir);
  const githubRepo =
    given.githubRepo ??
    githubRepoOf(
      (await readManifest(dir)).repository,
      join(dir, 'package.json'),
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
  const folder = basename(packagePath);
  const prefix = workspace ? `${folder}/` : '';
  const tag = `${prefix}\${version}`;
  const cliffConfig = posix(
    join(findPackageRoot(import.meta.url), 'cliff.toml'),
  );
  const cliff = [
    'npx git-cliff',
    `--config "${cliffConfig}"`,
    `--github-repo ${githubRepo}`,
    `--tag-pattern "^${prefix}[0-9]"`,
    ...(workspace
      ? [`--repository "${root}"`, `--include-path "${packagePath}/**"`]
      : []),
  ].join(' ');

  const generated = {
    git: {
      changelog: `${cliff} --unreleased --strip header`,
      commitMessage: workspace
        ? 'chore: release ${name}@${version}'
        : 'chore: release v${version}',
      tagName: tag,
      tagMatch: `${prefix}[0-9]*.[0-9]*.[0-9]*`,
      requireBranch: branch,
    },
    github: {
      release: true,
      releaseName: workspace ? '${name}@${version}' : '${version}',
      releaseNotes: `${cliff} --unreleased --tag ${tag} --strip header`,
    },
    hooks: {
      'after:init': [
        workspace ? `npm run verify --prefix "${root}"` : 'npm run verify',
      ],
      'after:bump': [
        `${cliff} --tag ${tag} -o CHANGELOG.md`,
        ...(workspace
          ? [
              `npm install --package-lock-only --ignore-scripts --prefix "${root}"`,
              `git add CHANGELOG.md "${root}/package-lock.json"`,
            ]
          : ['git add CHANGELOG.md']),
      ],
    },
    npm: { publish: kinds.includes('library') },
  };
  return {
    git: { ...generated.git, ...overrides.git },
    github: { ...generated.github, ...overrides.github },
    hooks: { ...generated.hooks, ...overrides.hooks },
    npm: { ...generated.npm, ...overrides.npm },
  };
};
