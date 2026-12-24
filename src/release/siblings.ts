/**
 * The release guard for workspace packages: a published package must not
 * declare a range for a sibling that excludes the sibling's version in the
 * repo, or that npm can't resolve for its users, nor leave out a sibling it
 * is said to need. Otherwise its users install one it was never built
 * against, or none. Reads the
 * repo's `package.json` files.
 *
 * @module
 */
import { resolve } from 'node:path';

import { gt, minVersion, satisfies, valid, validRange } from 'semver';

import { detectRepo } from '../detect/detectRepo.ts';
import { type PackageManifest, readManifest } from '../detect/manifest.ts';
import { gitPlace } from '../util/gitPlace.ts';

const fields = [
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
  'devDependencies',
] as const;

/** A range that a package has for a sibling. */
export interface SiblingRange {
  /** The `package.json` field it is in. */
  field: (typeof fields)[number];
  /** The range. */
  range: string;
  /** The sibling's manifest. */
  sibling: PackageManifest & { name: string };
}

/**
 * Every range a package has for a sibling.
 *
 * @param manifest - The package.
 * @param siblings - The repo's workspace packages; the package itself is ignored.
 * @returns The ranges, by sibling and then by field.
 */
export const siblingRanges = (
  manifest: PackageManifest,
  siblings: readonly PackageManifest[],
): SiblingRange[] =>
  siblings.flatMap((sibling) => {
    const { name } = sibling;
    if (name === undefined || name === manifest.name) return [];
    return fields.flatMap((field) => {
      const range = manifest[field]?.[name];
      return range === undefined
        ? []
        : [{ field, range, sibling: { ...sibling, name } }];
    });
  });

/** Whether npm takes `version` for `range`: `*`, or nothing, is any version, prereleases too, which semver leaves out. */
const accepts = (range: string, version: string): boolean =>
  ['', '*'].includes(range.trim()) || satisfies(version, range);

/** A range that `check-siblings --fix` can raise by itself: `^1.2`, `~1.2.3` or `1.2.3`. */
const simpleRange = /^\s*([~^]?)v?\d[^\s|]*\s*$/;

/**
 * The range to replace one with, of the same form, so it accepts a sibling's
 * version. Only a range for an older version has one: a range for a newer
 * version may mean the checkout is behind, and one of several parts, such as
 * `^1.0.0 || ^2.0.0`, says more than which version is current.
 *
 * @param range - The range.
 * @param version - The sibling's version.
 * @returns The new range; `undefined` when there is nothing to raise, or a person must choose.
 */
export const raisedRange = (
  range: string,
  version: string,
): string | undefined => {
  if (validRange(range) === null || valid(version) === null) return undefined;
  if (accepts(range, version)) return undefined;
  const operator = simpleRange.exec(range)?.[1];
  if (operator === undefined || (operator === '' && valid(range) === null))
    return undefined;
  const lowest = minVersion(range);
  return lowest !== null && gt(version, lowest)
    ? `${operator}${version}`
    : undefined;
};

/** What is wrong with one range for a sibling, if anything; `installed` says whether whoever installs the package gets the sibling too. */
const rangeProblem = (
  range: string,
  name: string,
  version: string | undefined,
  installed: boolean,
): string | undefined => {
  if (validRange(range) === null) {
    const path = range.startsWith('file:');
    // In this repo, the folder holds the version here.
    if (path && !installed) return undefined;
    const why = path
      ? 'a path only this repo can resolve'
      : `not a version range, so it may not give the ${name} in this repo`;
    const such = version === undefined ? '' : ` (such as ^${version})`;
    return `has ${name} ${range}, which is ${why}; use a range${such}`;
  }
  if (version === undefined || accepts(range, version)) return undefined;
  const remedy =
    raisedRange(range, version) === undefined
      ? `change the range by hand (such as ^${version})`
      : 'run `npx --no repo-tools check-siblings --fix` in this folder';
  return `has ${name} ${range}, which excludes ${version}, the version in this repo: release ${name} first if it isn't out, then ${remedy}`;
};

/**
 * Check a manifest's ranges for its siblings. A `file:` path is no problem
 * where nobody installs it: in a private package, or a devDependency.
 *
 * @param manifest - The package to release.
 * @param siblings - The repo's workspace packages; the package itself is ignored.
 * @returns A message per range that excludes its sibling's version or isn't a version range; empty when there is none.
 */
export const siblingProblems = (
  manifest: PackageManifest,
  siblings: readonly PackageManifest[],
): string[] =>
  siblingRanges(manifest, siblings).flatMap(({ field, range, sibling }) => {
    const installed = field !== 'devDependencies' && manifest.private !== true;
    const problem = rangeProblem(
      range,
      sibling.name,
      sibling.version,
      installed,
    );
    return problem === undefined ? [] : [`${field} ${problem}`];
  });

/**
 * Check that a manifest lists the siblings it is said to need.
 *
 * @param manifest - The package to release.
 * @param siblings - The repo's workspace packages.
 * @param required - The names of the siblings it must list, in any dependency field.
 * @returns A message per name it doesn't list, or that no workspace package has.
 */
export const missingSiblings = (
  manifest: PackageManifest,
  siblings: readonly PackageManifest[],
  required: readonly string[],
): string[] =>
  required.flatMap((name) => {
    if (!siblings.some((s) => s.name === name))
      return [
        `${name} is required, but no workspace package here has that name`,
      ];
    return fields.some((field) => manifest[field]?.[name] !== undefined)
      ? []
      : [`package.json does not list ${name}, which this package requires`];
  });

/** A package and the workspace packages of its repo. */
export interface PackageSiblings {
  /** The package directory, absolute. */
  dir: string;
  /** The way from it up to the repo root, as git gives it; `.` at the root. */
  up: string;
  /** The package's manifest. */
  manifest: PackageManifest;
  /** The manifests of the repo's workspace packages, the package's own too. */
  siblings: PackageManifest[];
}

/**
 * Read the package in a directory and its repo's workspace packages.
 *
 * @param cwd - The package directory.
 * @returns The manifests, and where the repo root is.
 * @throws Error when detection fails or a `package.json` is invalid.
 */
export const readSiblings = async (cwd: string): Promise<PackageSiblings> => {
  const dir = resolve(cwd);
  const up = gitPlace(dir).root;
  const root = resolve(dir, up);
  const { packages } = await detectRepo(root);
  return {
    dir,
    up,
    manifest: await readManifest(dir),
    siblings: await Promise.all(
      packages.map((p) => readManifest(resolve(root, p.dir))),
    ),
  };
};

/**
 * Check the package in a directory against its repo's workspace packages.
 *
 * @param cwd - The package directory; the current directory by default.
 * @param required - The names of the siblings it must depend on.
 * @returns A message per problem; empty when there is none.
 * @throws Error when detection fails or a `package.json` is invalid.
 */
export const checkSiblings = async (
  cwd = '.',
  required: readonly string[] = [],
): Promise<string[]> => {
  const { manifest, siblings } = await readSiblings(cwd);
  return [
    ...missingSiblings(manifest, siblings, required),
    ...siblingProblems(manifest, siblings),
  ];
};
