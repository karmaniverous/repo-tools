/**
 * Reads a manifest's `bin` field as npm does: a string names one command,
 * called after the package (its scope dropped); an object maps each command
 * to its file. Pure.
 *
 * @module
 */

/**
 * The commands a package declares, and the file each runs.
 *
 * @param name - The package's name, when it has one.
 * @param bin - Its `bin` field.
 * @returns Each command and its file; empty when there are none.
 */
export const binCommands = (
  name: unknown,
  bin: unknown,
): Record<string, string> => {
  if (typeof bin === 'string')
    return typeof name === 'string'
      ? { [name.replace(/^@[^/]+\//, '')]: bin }
      : {};
  if (typeof bin === 'object' && bin !== null)
    return Object.fromEntries(
      Object.entries(bin).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    );
  return {};
};
