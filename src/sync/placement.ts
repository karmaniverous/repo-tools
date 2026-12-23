/**
 * Where a template of a package folder lands: the catalog names its
 * destination `<package>/…` once, and a sync places it in each workspace
 * package. Pure.
 *
 * @module
 */
import type { Destination } from './catalog.ts';

/** Stands for a workspace package's directory in a catalog destination. */
export const packagePlaceholder = '<package>/';

/** The token for the way from a package up to the repo root (`../..`), in a package folder's templates. */
export const packageRootToken = 'packageRoot';

/** What {@link packageRootToken} renders to until the package is known: itself. */
export const packageRootMark = `{{${packageRootToken}}}`;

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
