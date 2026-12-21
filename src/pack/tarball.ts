/**
 * Packs a package with `npm pack` and checks the tarball's file list: a
 * built `dist`, every file the manifest names, and no forbidden file. The
 * check itself is pure; packing spawns npm.
 *
 * @module
 */
import { join } from 'node:path';

import { minimatch } from 'minimatch';
import { z } from 'zod';

import { npmOutput } from '../util/npm.ts';
import { parseOrThrow } from '../util/parseOrThrow.ts';

/** Files no tarball may hold, before a repo's own list: local overrides such as `.env.local`. */
export const defaultForbidden = ['**/*.local'];

const packOutputSchema = z.tuple([
  z.object({
    filename: z.string(),
    files: z.array(z.object({ path: z.string() })),
  }),
]);

/** A packed tarball. */
export interface Tarball {
  /** The tarball's path. */
  path: string;
  /** The files it holds, relative to the package. */
  files: string[];
}

/**
 * Pack the package in `dir` into `destination`, running no lifecycle
 * scripts: the pack check packs what the build left.
 *
 * @param dir - The package directory.
 * @param destination - Where to write the tarball.
 * @returns The tarball.
 * @throws Error when npm fails or reports something unexpected.
 */
export const packPackage = (dir: string, destination: string): Tarball => {
  const [packed] = parseOrThrow(
    packOutputSchema,
    JSON.parse(
      npmOutput(
        [
          'pack',
          '--json',
          '--ignore-scripts',
          '--pack-destination',
          destination,
        ],
        dir,
      ),
    ),
    `npm pack in ${dir}`,
  );
  return {
    path: join(destination, packed.filename),
    files: packed.files.map((f) => f.path),
  };
};

const inDist = (path: string) => path.startsWith('dist/');

const matches = (file: string, pattern: string) =>
  minimatch(file, pattern, { dot: true });

/** An `exports` wildcard as Node reads it: `*` matches any string, `/` included. */
const wildcard = (pattern: string) =>
  new RegExp(
    `^${pattern
      .split('*')
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
  );

/**
 * Check a tarball's file list against what its manifest names.
 *
 * @param files - The files in the tarball.
 * @param named - Every file the manifest names; a `*` matches any string.
 * @param forbidden - Glob patterns no packed file may match.
 * @param expectsDist - Whether the manifest's `files` lists `dist`, so the tarball must hold a built `dist` even when no entry names it.
 * @returns One message per problem; empty when the list is sound.
 */
export const checkTarballFiles = (
  files: readonly string[],
  named: readonly string[],
  forbidden: readonly string[],
  expectsDist: boolean,
): string[] => {
  const emptyDist = (expectsDist || named.some(inDist)) && !files.some(inDist);
  const missing = named.filter(
    (n) =>
      !(emptyDist && inDist(n)) &&
      (n.includes('*')
        ? !files.some((f) => wildcard(n).test(f))
        : !files.includes(n)),
  );
  const banned = files.filter((f) => forbidden.some((p) => matches(f, p)));
  return [
    ...(emptyDist ? ['dist is empty: build before the pack check'] : []),
    ...missing.map((m) => `the manifest names ${m}, which is not packed`),
    ...banned.map((b) => `${b} is packed but forbidden`),
  ];
};

/**
 * Whether a manifest's `files` ships the `dist` folder.
 *
 * @param files - The manifest's `files`, if it has them.
 * @returns `true` when one entry is `dist` or a path inside it.
 */
export const shipsDist = (files: readonly string[] | undefined): boolean =>
  (files ?? []).some((f) => /^(\.\/)?dist(\/|$)/.test(f));
