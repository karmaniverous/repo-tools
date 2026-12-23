/**
 * Checks that every published package releases through the shared preset:
 * without it a release would skip the package's gates, its build or its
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

/**
 * Find the published packages whose release config isn't the shared one.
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
    packages.filter(isPublished).map(async ({ dir }) => {
      const at = dir === '.' ? '' : `${dir}/`;
      const path = join(root, dir, configName);
      const shared =
        existsSync(path) && (await readFile(path, 'utf8')).includes(factory);
      const manifest = await readManifest(join(root, dir));
      return [
        ...(shared
          ? []
          : [`${at}${configName} must export the shared ${factory}()`]),
        // The release writes CHANGELOG.md with this script. A missing one is sync's to write.
        ...(ownChangelog ||
        changelogCommand.test(
          manifest.scripts?.changelog ?? 'repo-tools changelog',
        )
          ? []
          : [
              `${at}package.json has a changelog script of its own; delete it, and sync writes the one releases need`,
            ]),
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
