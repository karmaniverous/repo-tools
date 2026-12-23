/**
 * Checks that every package that makes releases, because it is published or
 * has a `release` script, does so through the shared preset: without it a
 * release would skip the package's gates, its build or its
 * changelog, and nothing else would fail. Reads each package's
 * `.release-it.ts` and `package.json`.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { isPublished } from '../detect/kinds.ts';
import { readManifest } from '../detect/manifest.ts';
import type { Detection } from '../detect/schema.ts';

const configName = '.release-it.ts';
const factory = 'createReleaseItConfig';

/** `repo-tools changelog`, installed or run from its own source. */
const changelogCommand = /\brepo-tools\b.* changelog(\s|$)/;

/** What is wrong with a package's `changelog` script. A missing one is sync's to write in a published package. */
const changelogProblem = (
  changelog: string | undefined,
  published: boolean,
): string | undefined => {
  if (changelog === undefined)
    return published
      ? undefined
      : 'has a release script but no changelog script, which the release runs; add "changelog": "repo-tools changelog"';
  return changelogCommand.test(changelog)
    ? undefined
    : published
      ? 'has a changelog script of its own; delete it, and sync writes the one releases need'
      : 'has a changelog script of its own; make it "repo-tools changelog", which releases need';
};

/**
 * Find the packages that make releases and whose release config isn't the
 * shared one: each published package, and each private one with a `release`
 * script.
 *
 * @param detection - The repo's detection.
 * @param ownChangelog - Whether an extension replaces the `changelog` script, which is then not checked.
 * @returns A message per problem; empty when there is none.
 */
export const releaseConfigProblems = async (
  { root, packages }: Detection,
  ownChangelog = false,
): Promise<string[]> => {
  const problems = await Promise.all(
    packages.map(async (pkg) => {
      const { dir, template } = pkg;
      const published = isPublished(pkg);
      const manifest = await readManifest(join(root, dir));
      if (template || !(published || manifest.scripts?.release !== undefined))
        return [];
      const at = dir === '.' ? '' : `${dir}/`;
      const path = join(root, dir, configName);
      const shared =
        existsSync(path) && (await readFile(path, 'utf8')).includes(factory);
      const changelog = ownChangelog
        ? undefined
        : changelogProblem(manifest.scripts?.changelog, published);
      return [
        ...(shared
          ? []
          : [`${at}${configName} must export the shared ${factory}()`]),
        ...(changelog === undefined ? [] : [`${at}package.json ${changelog}`]),
        ...(Object.hasOwn(manifest, 'release-it')
          ? [
              `${at}package.json still has a release-it key; move what it adds to ${configName}`,
            ]
          : []),
      ];
    }),
  );
  return problems.flat();
};
