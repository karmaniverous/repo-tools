/**
 * `check-siblings --fix`: raises a workspace package's ranges that leave out
 * a sibling's version in the repo, once that version is published, and
 * updates the lockfile. Asks the registry, writes `package.json`, and runs
 * `npm install` at the repo root. Commits nothing.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { PackageManifest } from '../detect/manifest.ts';
import { parseJson, rewriteJson } from '../sync/json.ts';
import { messageOf } from '../util/messageOf.ts';
import { npmHasVersion, npmOutput } from '../util/npm.ts';
import {
  raisedRange,
  readSiblings,
  type SiblingRange,
  siblingRanges,
} from './siblings.ts';

/** One range raised. */
export interface RaisedRange extends SiblingRange {
  /** The sibling's version in the repo. */
  version: string;
  /** The range as it is now; `range` is what it was. */
  to: string;
}

/** What a fix changed. */
export interface SiblingsFix {
  /** The ranges raised; empty when there was none to raise. */
  raised: RaisedRange[];
  /** The files to commit, relative to the package directory. */
  files: string[];
}

/** The ranges of a manifest that can be raised to take its siblings' versions. */
const raisable = (
  manifest: PackageManifest,
  siblings: readonly PackageManifest[],
): RaisedRange[] =>
  siblingRanges(manifest, siblings).flatMap((found) => {
    const { version } = found.sibling;
    if (version === undefined) return [];
    const to = raisedRange(found.range, version);
    return to === undefined ? [] : [{ ...found, version, to }];
  });

/** Fail unless each sibling to be taken is out; a private one is never published. */
const requirePublished = (
  raised: readonly RaisedRange[],
  root: string,
): void => {
  const published = new Map(
    raised
      .filter(({ sibling }) => sibling.private !== true)
      .map(({ sibling: { name, publishConfig }, version }) => [
        name,
        { name, version, publishConfig },
      ]),
  );
  const missing = [...published.values()].filter(
    (p) => !npmHasVersion(p, root),
  );
  if (missing.length > 0)
    throw new Error(
      [
        ...missing.map(
          ({ name, version }) => `The registry shows no ${name} ${version}.`,
        ),
        'Nothing was changed. If it is not released, release it first. If it was released in the last few minutes, wait for it to appear, then run this again. If it is restricted, sign in to npm first.',
      ].join('\n'),
    );
};

/** Whether git has a change to a file to commit: not when it is missing or ignored. */
const hasChange = (dir: string, file: string): boolean =>
  execFileSync(
    'git',
    ['status', '--porcelain', '--untracked-files=normal', '--', file],
    {
      cwd: dir,
      encoding: 'utf8',
    },
  ) !== '';

/** Run `change`, putting the files back as they were, or removing the ones that weren't there, if it fails. */
const orRestore = async (
  paths: readonly string[],
  change: () => Promise<void>,
): Promise<void> => {
  const before = await Promise.all(
    paths.map(
      async (path) =>
        [path, existsSync(path) ? await readFile(path) : undefined] as const,
    ),
  );
  try {
    await change();
  } catch (error) {
    for (const [path, content] of before)
      await (content === undefined
        ? rm(path, { force: true })
        : writeFile(path, content));
    throw new Error(
      `${messageOf(error)}\npackage.json and package-lock.json are as they were.`,
      { cause: error },
    );
  }
};

/**
 * Raise the ranges of the package in a directory that leave out a sibling's
 * version, and update the lockfile. All or nothing: when one of the versions
 * isn't published, or `npm install` fails, `package.json` and the lockfile
 * stay as they were.
 *
 * @param cwd - The package directory; the current directory by default.
 * @returns What changed. A problem that raising a range can't fix is left for `checkSiblings` to report.
 * @throws Error when a version isn't published, its registry gives no answer, or `npm install` fails.
 */
export const fixSiblings = async (cwd = '.'): Promise<SiblingsFix> => {
  const { dir, up, manifest, siblings } = await readSiblings(cwd);
  const raised = raisable(manifest, siblings);
  if (raised.length === 0) return { raised, files: [] };
  const root = join(dir, up);
  requirePublished(raised, root);

  const files = ['package.json', `${up}/package-lock.json`];
  const path = join(dir, 'package.json');
  await orRestore(
    files.map((file) => join(dir, file)),
    async () => {
      const text = await readFile(path, 'utf8');
      const next = structuredClone(manifest);
      for (const { field, sibling, to } of raised)
        next[field] = { ...next[field], [sibling.name]: to };
      await writeFile(
        path,
        await rewriteJson(text, parseJson(text, path), next, path),
      );
      const install = ['install', '--no-audit', '--no-fund'];
      npmOutput(install, root);
      // npm drops the registry's copy of the sibling, which the old range
      // needed, from the lockfile, but leaves its folder until the next
      // install. Until then the package would build against that old copy.
      const stale = raised.some(({ sibling }) =>
        existsSync(join(dir, 'node_modules', sibling.name)),
      );
      if (stale) npmOutput(install, root);
    },
  );
  return { raised, files: files.filter((file) => hasChange(dir, file)) };
};

/**
 * What `check-siblings --fix` prints: each range raised, and how to commit
 * them, since a release refuses uncommitted changes.
 *
 * @param fix - What changed.
 * @returns The text, with no final newline.
 */
export const formatFix = ({ raised, files }: SiblingsFix): string => {
  if (raised.length === 0) return 'No range to raise.';
  const taken = new Set(raised.map((r) => `${r.sibling.name} ${r.version}`));
  return [
    ...raised.map((r) => `${r.field}: ${r.sibling.name} ${r.range} -> ${r.to}`),
    ...(files.length === 0
      ? []
      : [
          '',
          'Commit this before you release:',
          `  git add ${files.join(' ')}`,
          `  git commit -m "chore(deps): take ${[...taken].join(', ')}" ${files.join(' ')}`,
        ]),
  ].join('\n');
};
