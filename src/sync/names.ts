/**
 * Maps a template's path to its destination path: npm never packs a file
 * named `.gitignore`, `.npmrc` or `.npmignore`, so those templates are
 * stored undotted and written dotted. Pure.
 *
 * @module
 */

/** The file names npm drops from a package, stored without their dot. */
const undotted: ReadonlySet<string> = new Set([
  'gitignore',
  'npmignore',
  'npmrc',
]);

/**
 * The destination of a template.
 *
 * @param path - The template's path inside its folder, with `/` separators.
 * @returns The path it is written to in a repo.
 */
export const destinationOf = (path: string): string => {
  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1);
  return undotted.has(name) ? `${path.slice(0, slash + 1)}.${name}` : path;
};
