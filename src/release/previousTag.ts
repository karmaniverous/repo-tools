/**
 * The previous regular release, where a release's notes start, so they
 * cover the prereleases made since. Spawns git.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';

import { compare, valid } from 'semver';

/** The tags git-cliff skips, so that their commits count for the next regular release: a `-` after the version, before any `+`. */
export const prereleaseTags = '^[^+]*[0-9]+[.][0-9]+[.][0-9]+-';

/** What a tag may hold to go unescaped into a shell command inside double quotes. */
const shellSafe = /^[\w./+@-]+$/;

/**
 * The newest regular release tag in a package's history.
 *
 * @param dir - A directory in the repo.
 * @param prefix - What comes before the version in the package's tags.
 * @returns The tag with the highest version reachable from `HEAD`; `undefined` before the first release.
 * @throws Error when git fails, or the tag can't go into a shell command.
 */
export const previousRegularTag = (
  dir: string,
  prefix: string,
): string | undefined => {
  const versionOf = (tag: string) => tag.slice(prefix.length);
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  // A repo with no commit yet has no HEAD to look behind.
  if (git('rev-list', '--max-count=1', '--all') === '') return undefined;
  const tag = git('tag', '--merged', 'HEAD')
    .split(/\r?\n/)
    .filter(
      (t) =>
        t.startsWith(prefix) &&
        /^\d/.test(versionOf(t)) &&
        valid(versionOf(t)) !== null &&
        !new RegExp(prereleaseTags).test(t),
    )
    .sort((a, b) => compare(versionOf(a), versionOf(b)))
    .at(-1);
  if (tag !== undefined && !shellSafe.test(tag))
    throw new Error(`Tag ${tag} can't be used in a release command`);
  return tag;
};
