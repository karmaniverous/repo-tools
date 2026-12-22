/**
 * What a scratch consumer needs of a repo's `.npmrc` to install the same
 * packages: where each scope's registry is, and how to sign in. Every other
 * setting is left out, since a package's users don't have it. Pure.
 *
 * @module
 */

/** `registry`, `@scope:registry`, and a registry's own settings (`//host/:_authToken`). */
const registryKey = /^\s*(?:(?:@[^:=\s]+:)?registry|\/\/[^=\s]+)\s*=/;

/** A variable npm must find in the environment: `${NAME}`, but not `${NAME?}` or one with a default. */
const requiredVariable = /\$\{(\w+)\}/g;

/**
 * Pick the registry settings out of an `.npmrc`. A line that names a
 * variable the environment lacks is left out: npm would send the name itself,
 * in place of what the user's own npm config says.
 *
 * @param npmrc - The repo's `.npmrc`.
 * @param env - The environment npm will run in.
 * @returns The consumer's `.npmrc`; empty when there is nothing to pass on.
 */
export const registryConfig = (
  npmrc: string,
  env: Readonly<Record<string, string | undefined>>,
): string =>
  npmrc
    .split(/\r?\n/)
    .filter(
      (line) =>
        registryKey.test(line) &&
        [...line.matchAll(requiredVariable)].every(
          ([, name]) => env[name] !== undefined,
        ),
    )
    .map((line) => `${line}\n`)
    .join('');
