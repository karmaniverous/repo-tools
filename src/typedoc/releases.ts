/**
 * Each published package's current release, as Markdown for the docs home
 * page. Docs are published from a release tag, where a package's
 * `package.json` version is its current release. Reads the repo's
 * `package.json` files.
 *
 * @module
 */
import { join } from 'node:path';

import type { CommentDisplayPart } from 'typedoc';

import { detectRepo } from '../detect/detectRepo.ts';
import { isPublished } from '../detect/kinds.ts';
import { readManifest } from '../detect/manifest.ts';
import { githubRepoOf } from '../util/githubRepo.ts';

/** One published package. */
export interface PackageRelease {
  /** Its npm name. */
  name: string;
  /** Its version; `0.0.0` before its first release. */
  version: string;
  /** Its GitHub release, when the repo names a GitHub repository. */
  url?: string;
}

/** The version a package has before its first release. */
const unreleased = '0.0.0';

/**
 * Read each published package's current release.
 *
 * @param root - The repo root; the current directory by default.
 * @returns The packages, in detection order.
 * @throws Error when detection fails or a `package.json` is invalid.
 */
export const readReleases = async (root = '.'): Promise<PackageRelease[]> => {
  const detection = await detectRepo(root);
  const { repository } = await readManifest(detection.root);
  const repo = githubRepoOf(repository, join(detection.root, 'package.json'));
  return Promise.all(
    detection.packages.filter(isPublished).map(async ({ dir, name = dir }) => {
      const { version = unreleased } = await readManifest(
        join(detection.root, dir),
      );
      const folder = dir === '.' ? '' : `${dir.split('/').at(-1) ?? ''}/`;
      return {
        name,
        version,
        ...(repo === undefined || version === unreleased
          ? {}
          : {
              url: `https://github.com/${repo}/releases/tag/${folder}${version}`,
            }),
      };
    }),
  );
};

const releaseCell = ({ version, url }: PackageRelease) =>
  version === unreleased
    ? 'not released yet'
    : url === undefined
      ? version
      : `[${version}](${url})`;

/**
 * Write the releases as Markdown: a line for one package, a table for more.
 *
 * @param releases - The packages.
 * @returns The Markdown; empty when there is no package.
 */
export const formatReleases = (releases: readonly PackageRelease[]): string => {
  if (releases.length === 0) return '';
  if (releases.length === 1)
    return `**Current release:** ${releaseCell(releases[0])}`;
  return [
    '| Package | Current release |',
    '| --- | --- |',
    ...releases.map(
      (r) =>
        `| [${r.name}](https://www.npmjs.com/package/${r.name}) | ${releaseCell(r)} |`,
    ),
  ].join('\n');
};

/**
 * Put Markdown on a home page, under its title or, without one, at the top.
 *
 * @param readme - The home page, as TypeDoc holds it.
 * @param markdown - What to add.
 * @returns The new home page.
 */
export const addUnderTitle = (
  readme: readonly CommentDisplayPart[],
  markdown: string,
): CommentDisplayPart[] => {
  if (markdown === '') return [...readme];
  const [first, ...rest] = readme;
  const title = /^\s*# .*(?:\n|$)/.exec(
    readme.length > 0 && first.kind === 'text' ? first.text : '',
  )?.[0];
  if (title === undefined)
    return [{ kind: 'text', text: `${markdown}\n\n` }, ...readme];
  return [
    {
      kind: 'text',
      text: `${title}\n${markdown}\n\n${first.text.slice(title.length)}`,
    },
    ...rest,
  ];
};
