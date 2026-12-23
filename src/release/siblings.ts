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

import { satisfies, validRange } from 'semver';

import { detectRepo } from '../detect/detectRepo.ts';
import { type PackageManifest, readManifest } from '../detect/manifest.ts';
import { gitPlace } from '../util/gitPlace.ts';

const fields = [
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
  'devDependencies',
] as const;

/** Whether npm takes `version` for `range`: `*`, or nothing, is any version, prereleases too, which semver leaves out. */
const accepts = (range: string, version: string): boolean =>
  ['', '*'].includes(range.trim()) || satisfies(version, range);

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
  return version === undefined || accepts(range, version)
    ? undefined
    : `has ${name} ${range}, which excludes ${version}, the version in this repo: release ${name} first if it isn't out, then raise the range (such as ^${version})`;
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
  siblings.flatMap(({ name, version }) =>
    name === undefined || name === manifest.name
      ? []
      : fields.flatMap((field) => {
          const range = manifest[field]?.[name];
          if (range === undefined) return [];
          const installed =
            field !== 'devDependencies' && manifest.private !== true;
          const problem = rangeProblem(range, name, version, installed);
          return problem === undefined ? [] : [`${field} ${problem}`];
        }),
  );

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
  const dir = resolve(cwd);
  const root = resolve(dir, gitPlace(dir).root);
  const { packages } = await detectRepo(root);
  const manifest = await readManifest(dir);
  const siblings = await Promise.all(
    packages.map((p) => readManifest(resolve(root, p.dir))),
  );
  return [
    ...missingSiblings(manifest, siblings, required),
    ...siblingProblems(manifest, siblings),
  ];
};
