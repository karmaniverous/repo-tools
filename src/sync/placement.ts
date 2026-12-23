/**
 * What a template gets from the repo it lands in. The catalog names a package
 * folder's destination `<package>/…` once, and a sync places it in each
 * workspace package; a workspaces folder's scripts learn where the packages
 * are. Pure.
 *
 * @module
 */
import type { DetectedPackage } from '../detect/schema.ts';
import type { Destination } from './catalog.ts';

/** Stands for a workspace package's directory in a catalog destination. */
export const packagePlaceholder = '<package>/';

/** The token for the way from a package up to the repo root (`../..`), in a package folder's templates. */
export const packageRootToken = 'packageRoot';

/** What {@link packageRootToken} renders to until the package is known: itself. */
export const packageRootMark = `{{${packageRootToken}}}`;

/** The token for the ESLint options that leave the workspace packages out, in the templates of a repo with workspaces. */
export const ignorePackagesToken = 'ignorePackages';

/** What {@link ignorePackagesToken} renders to until the repo is known: itself. */
export const ignorePackagesMark = `{{${ignorePackagesToken}}}`;

/** The folder that usually holds the packages, left out as a whole. */
const packagesFolder = 'packages/';

/** The ESLint option that leaves a folder out, as text inside a JSON string: quoted, unless no shell reads anything into its name. */
const ignoring = (dir: string): string =>
  `--ignore-pattern ${/^[\w./-]+$/.test(dir) ? dir : `\\"${dir}\\"`}`;

/**
 * Give a root destination the repo's packages: `packages/` is left out as a
 * whole, and so is each package outside it, which its own `lint` covers. A
 * template package outside it has no `lint`, so the root's still covers it.
 *
 * @param destination - A destination at the repo root.
 * @param packages - The repo's packages.
 * @returns The destination, with its templates' text for that repo.
 */
export const placeAtRoot = (
  destination: Destination,
  packages: readonly DetectedPackage[],
): Destination => {
  const elsewhere = packages
    .filter((p) => !p.template && p.dir !== '.')
    .map((p) => `${p.dir}/`)
    .filter((dir) => !dir.startsWith(packagesFolder))
    // Detection's order depends on the machine's locale; a script must not.
    .sort();
  const options = [packagesFolder, ...elsewhere].map(ignoring).join(' ');
  return {
    ...destination,
    templates: destination.templates.map((t) => ({
      ...t,
      content: t.content.replaceAll(ignorePackagesMark, options),
    })),
  };
};

/**
 * Place a catalog destination in one workspace package.
 *
 * @param destination - A destination under {@link packagePlaceholder}.
 * @param dir - The package's directory, relative to the repo root.
 * @returns The destination, with its path and its templates' text for that package.
 */
export const placeInPackage = (
  destination: Destination,
  dir: string,
): Destination => {
  const { dest, templates } = destination;
  const up = dir
    .split('/')
    .map(() => '..')
    .join('/');
  return {
    ...destination,
    dest: `${dir}/${dest.slice(packagePlaceholder.length)}`,
    templates: templates.map((t) => ({
      ...t,
      content: t.content.replaceAll(packageRootMark, up),
    })),
  };
};
