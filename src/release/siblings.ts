/**
 * The release guard for workspace packages: a published package must not
 * declare a range for a sibling that excludes the sibling's version in the
 * repo, or its users install one it was never built against. Reads the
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

/**
 * Check a manifest's ranges for its siblings.
 *
 * @param manifest - The package to release.
 * @param siblings - The repo's workspace packages; the package itself and any without a version are ignored.
 * @returns A message per range that excludes its sibling's version; empty when none does.
 */
export const siblingProblems = (
  manifest: PackageManifest,
  siblings: readonly PackageManifest[],
): string[] =>
  siblings.flatMap(({ name, version }) =>
    name === undefined || version === undefined || name === manifest.name
      ? []
      : fields.flatMap((field) => {
          const range = manifest[field]?.[name];
          // A range semver can't read (file:, workspace:) names the sibling itself.
          return range === undefined ||
            validRange(range) === null ||
            satisfies(version, range)
            ? []
            : [
                `${field} has ${name} ${range}, which excludes ${version}, the version in this repo: release ${name} first if it isn't out, then raise the range (such as ^${version})`,
              ];
        }),
  );

/**
 * Check the package in a directory against its repo's workspace packages.
 *
 * @param cwd - The package directory; the current directory by default.
 * @returns A message per problem; empty when there is none.
 * @throws Error when detection fails or a `package.json` is invalid.
 */
export const checkSiblings = async (cwd = '.'): Promise<string[]> => {
  const dir = resolve(cwd);
  const root = resolve(dir, gitPlace(dir).root);
  const { packages } = await detectRepo(root);
  return siblingProblems(
    await readManifest(dir),
    await Promise.all(packages.map((p) => readManifest(resolve(root, p.dir)))),
  );
};
