/**
 * Finds a package installed for a directory the way Node does, in the
 * nearest `node_modules` at or above it, and reads its version; names the
 * peers and Node types a scratch consumer installs beside a tarball. Reads
 * the file system.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { z } from 'zod';

const versionSchema = z.object({ version: z.string() });

/**
 * The directory of `name` installed for `dir`.
 *
 * @param name - The package name.
 * @param dir - The directory to resolve from.
 * @returns The package's directory, or `undefined` when none is installed.
 */
export const installedDir = (name: string, dir: string): string | undefined => {
  for (let at = dir; ; at = dirname(at)) {
    const candidate = join(at, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    if (dirname(at) === at) return undefined;
  }
};

/**
 * The version of `name` installed for `dir`.
 *
 * @param name - The package name.
 * @param dir - The directory to resolve from.
 * @returns The installed version, or `undefined` when none is installed.
 * @throws Error when the installed `package.json` has no version.
 */
export const installedVersion = async (
  name: string,
  dir: string,
): Promise<string | undefined> => {
  const found = installedDir(name, dir);
  if (found === undefined) return undefined;
  return versionSchema.parse(
    JSON.parse(await readFile(join(found, 'package.json'), 'utf8')),
  ).version;
};

/** What a scratch consumer installs beside a tarball, `name@version` each. */
export interface Companions {
  /** Required peers and Node's types: installed with the tarball. */
  required: string[];
  /** Optional peers: installed only after the main entry and commands are proved without them. */
  optional: string[];
}

/**
 * What a scratch consumer installs beside a package's tarball: each of its
 * peers, and Node's types unless it depends on them, at the version
 * installed for the package; one not installed there is left out.
 *
 * @param manifest - The package's `dependencies`, `peerDependencies` and `peerDependenciesMeta`.
 * @param dir - The package's directory.
 * @returns The required and the optional ones.
 */
export const installedCompanions = async (
  {
    dependencies = {},
    peerDependencies = {},
    peerDependenciesMeta = {},
  }: {
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    peerDependenciesMeta?: Record<
      string,
      { optional?: boolean | undefined } | undefined
    >;
  },
  dir: string,
): Promise<Companions> => {
  const names = Object.keys(peerDependencies);
  if (!('@types/node' in peerDependencies) && !('@types/node' in dependencies))
    names.push('@types/node');
  const companions: Companions = { required: [], optional: [] };
  for (const name of names) {
    const version = await installedVersion(name, dir);
    if (version !== undefined)
      companions[
        peerDependenciesMeta[name]?.optional === true ? 'optional' : 'required'
      ].push(`${name}@${version}`);
  }
  return companions;
};
