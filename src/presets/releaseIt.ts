/**
 * `createReleaseItConfig`: release-it for one package. A single-package repo
 * tags `x.y.z`; a workspace package tags `<folder>/x.y.z` and its changelog
 * covers only its own folder. The package's `changelog` script writes
 * `CHANGELOG.md`, and git-cliff the GitHub release notes, both with the shared
 * `cliff.toml` or the config given; `after:init` runs the
 * package's own `verify`, after checking a workspace package's ranges for its
 * siblings; a `library` publishes to npm; `after:release` pushes a
 * `release/<tag>` branch. Reads `package.json` and runs git in the package
 * directory.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { Config } from 'release-it';
import { z } from 'zod';

import { planChangelog } from '../release/changelog.ts';
import { pluginManifest } from '../release/pluginVersion.ts';
import { parseOrThrow } from '../util/parseOrThrow.ts';
import { kindsSchema, resolveKinds } from './kinds.ts';

/** Runs a script of the package. In a workspace package, npm would print an error block under a failed script's own output; the flag stops that. */
const npmRun = 'npm run --no-workspaces';

const sectionSchema = z.record(z.string(), z.unknown());

/** Options for {@link createReleaseItConfig}. */
export const releaseItOptionsSchema = z.strictObject({
  /** The package's kinds; a `library` publishes to npm. Detected from the package at `cwd` when absent. */
  kinds: kindsSchema,
  /** The branch a release must run from. */
  branch: z.string().min(1).default('main'),
  /** Commands run once the version is bumped, before the build and the changelog, in the package directory: whatever writes a file that carries the version. What they change in tracked files goes into the release commit. */
  afterBump: z.array(z.string().trim().min(1)).default([]),
  /** A git-cliff config file, for the changelog and the release notes, relative to the package directory; the shared `cliff.toml` by default. */
  changelogConfig: z.string().min(1).optional(),
  /** The workspace packages this one must depend on, by name: a release stops when `package.json` doesn't list one. */
  siblings: z
    .array(z.string().regex(/^(@[\w.~-]+\/)?[\w.~-]+$/, 'a package name'))
    .default([]),
  /** GitHub `owner/repo`, for git-cliff's links; from the package's `repository` by default. */
  githubRepo: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/, 'owner/repo')
    .optional(),
  /** The package directory, which must be the one release-it runs in: the hooks' paths and git-cliff's `--repository` are relative to it. The current directory by default. */
  cwd: z.string().optional(),
  /** Merged over the generated config, section by section (`git`, `github`, `npm`, `hooks`), and no other; a hook given here replaces the generated one. */
  overrides: z
    .strictObject({
      /** release-it's `git` section. */
      git: sectionSchema.optional(),
      /** Its `github` section. */
      github: sectionSchema.optional(),
      /** Its `npm` section. */
      npm: sectionSchema.optional(),
      /** Its `hooks` section. */
      hooks: sectionSchema.optional(),
    })
    .default({}),
});

/** Options for {@link createReleaseItConfig}, as written. */
export type ReleaseItOptions = z.input<typeof releaseItOptionsSchema>;

/**
 * Build a package's release-it config.
 *
 * @param options - Kinds, release branch, commands after the bump, changelog config, required siblings, GitHub repo, package directory and overrides.
 * @returns The release-it config.
 * @throws Error on an unknown option or section of `overrides`, no `package.json`, no GitHub repository to link to, or no file at `changelogConfig`.
 *
 * @example
 * ```ts
 * export default createReleaseItConfig({
 *   cwd: import.meta.dirname,
 *   afterBump: ['npm run openapi'],
 * });
 * ```
 */
export const createReleaseItConfig = async (
  options: ReleaseItOptions = {},
): Promise<Config> => {
  const { afterBump, branch, cwd, overrides, siblings, ...given } =
    parseOrThrow(releaseItOptionsSchema, options, 'createReleaseItConfig');
  const dir = resolve(cwd ?? process.cwd());
  const kinds = await resolveKinds(given.kinds, 'createReleaseItConfig', dir);
  const publish = kinds.includes('library');
  const { githubRepo, changelogConfig } = given;
  const { root, prefix, cliff, range, builds, config } = await planChangelog(
    dir,
    { githubRepo, config: changelogConfig },
  );
  const workspace = root !== '.';
  const tag = `${prefix}\${version}`;
  const releaseBranch = `release/${tag}`;
  const required =
    siblings.length > 0
      ? ['--requires', ...siblings.map((name) => `"${name}"`)]
      : [];
  const notes = [cliff, range, '--strip header'].filter((s) => s !== '');

  const generated = {
    git: {
      changelog: notes.join(' '),
      commitMessage: workspace
        ? 'chore: release ${name} v${version}'
        : 'chore: release v${version}',
      tagName: tag,
      tagMatch: `${prefix}[0-9]*.[0-9]*.[0-9]*`,
      requireBranch: branch,
    },
    github: {
      release: true,
      releaseName: "${name.split('/').pop()}@${version}",
      releaseNotes: [...notes, `--tag ${tag}`].join(' '),
    },
    hooks: {
      'after:init': [
        ...(workspace || siblings.length > 0
          ? [['npx --no repo-tools check-siblings', ...required].join(' ')]
          : []),
        `${npmRun} verify`,
      ],
      'after:bump': [
        ...(existsSync(join(dir, pluginManifest))
          ? ['npx --no repo-tools plugin-version']
          : []),
        ...afterBump,
        // The build verify made carries the old version, if it carries one.
        ...(publish && builds ? [`${npmRun} build`] : []),
        [
          `${npmRun} changelog -- --tag ${tag}`,
          ...(githubRepo === undefined ? [] : [`--github-repo ${githubRepo}`]),
          ...(changelogConfig === undefined ? [] : [`--config "${config}"`]),
        ].join(' '),
        ...(workspace
          ? [
              `npm install --package-lock-only --ignore-scripts --prefix "${root}"`,
              `git add CHANGELOG.md "${root}/package-lock.json"`,
            ]
          : ['git add CHANGELOG.md']),
      ],
      'after:release': [
        `git switch -c ${releaseBranch}`,
        `git push -u origin ${releaseBranch}`,
        'git switch ${branchName}',
      ],
    },
    npm: { publish },
  };
  return {
    git: { ...generated.git, ...overrides.git },
    github: { ...generated.github, ...overrides.github },
    hooks: { ...generated.hooks, ...overrides.hooks },
    npm: { ...generated.npm, ...overrides.npm },
  };
};
