/**
 * `check-siblings --fix`: raises a workspace package's ranges that leave out
 * a sibling's version in the repo, once that version is published, and
 * updates the lockfile. Asks the registry, writes `package.json`, and runs
 * `npm install` at the repo root. Commits the two files when asked to.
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
import { npmOutput, type PublishedVersion } from '../util/npm.ts';
import { type AwaitOptions, awaitPublished } from './awaitPublished.ts';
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

/** Options for {@link fixSiblings}. */
export interface FixOptions {
  /** The files will be committed, so stop if one has a change already. */
  commit?: boolean;
  /** How to wait for a version to be published. */
  wait?: AwaitOptions;
}

/** What a fix changed. */
export interface SiblingsFix {
  /** The ranges raised; empty when there was none to raise. */
  raised: RaisedRange[];
  /** The files to commit, relative to the package directory. */
  files: string[];
  /** Why nothing was changed, when something stood in the way. */
  stopped?: string;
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

/** The versions to be taken that must be published: a private sibling never is. */
const toPublish = (raised: readonly RaisedRange[]): PublishedVersion[] => [
  ...new Map(
    raised
      .filter(({ sibling }) => sibling.private !== true)
      .map(({ sibling: { name, publishConfig }, version }) => [
        name,
        { name, version, publishConfig },
      ]),
  ).values(),
];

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

/** Why nothing was changed when versions aren't published. */
const notPublished = (versions: readonly PublishedVersion[]): string =>
  [
    ...versions.map(
      ({ name, version }) => `npm doesn't show ${name} ${version}.`,
    ),
    'Nothing was changed. If it is not released, release it first. If it is restricted, sign in to npm. Then run this again.',
  ].join('\n');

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
 * version, and update the lockfile. Waits for a version that the registry
 * doesn't show yet. All or nothing: when it still doesn't, or `npm install`
 * fails, `package.json` and the lockfile stay as they were.
 *
 * @param cwd - The package directory; the current directory by default.
 * @param options - Whether the files will be committed, and how to wait.
 * @returns What changed. A problem that raising a range can't fix is left for `checkSiblings` to report.
 * @throws Error when a registry gives no answer, or `npm install` fails.
 */
export const fixSiblings = async (
  cwd = '.',
  { commit = false, wait }: FixOptions = {},
): Promise<SiblingsFix> => {
  const { dir, up, manifest, siblings } = await readSiblings(cwd);
  const found = raisable(manifest, siblings);
  if (found.length === 0) return { raised: found, files: [] };
  const root = join(dir, up);
  const files = ['package.json', `${up}/package-lock.json`];
  const stop = (stopped: string) => ({ raised: [], files: [], stopped });
  /** Whether the commit would take a change that was there before. */
  const mixed = () => commit && files.some((file) => hasChange(dir, file));
  const uncommitted =
    'package.json or package-lock.json already has a change that is not committed. Nothing was changed. Commit or undo it, or run this without --commit.';

  if (mixed()) return stop(uncommitted);
  const missing = await awaitPublished(toPublish(found), root, wait);
  if (missing.length > 0) return stop(notPublished(missing));
  // The wait is long enough to edit a file in.
  if (mixed()) return stop(uncommitted);
  const path = join(dir, 'package.json');
  const text = await readFile(path, 'utf8');
  const current = parseJson(text, path) as PackageManifest;
  const raised = found.filter(
    ({ field, sibling, range }) => current[field]?.[sibling.name] === range,
  );
  if (raised.length === 0) return { raised, files: [] };

  await orRestore(
    files.map((file) => join(dir, file)),
    async () => {
      const next = structuredClone(current);
      for (const { field, sibling, to } of raised)
        next[field] = { ...next[field], [sibling.name]: to };
      await writeFile(path, await rewriteJson(text, current, next, path));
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

/** The message of the commit that takes the raised ranges. */
const commitMessage = (raised: readonly RaisedRange[]): string => {
  const taken = new Set(raised.map((r) => `${r.sibling.name} ${r.version}`));
  return `chore(deps): take ${[...taken].join(', ')}`;
};

/** The commands that commit a fix. */
const commitCommands = ({ raised, files }: SiblingsFix): string[] => [
  `  git add ${files.join(' ')}`,
  `  git commit -m "${commitMessage(raised)}" ${files.join(' ')}`,
];

/**
 * What `check-siblings --fix` prints: why it stopped, or each range raised
 * and, unless they are about to be committed, how to commit them, since a
 * release refuses uncommitted changes.
 *
 * @param fix - What changed.
 * @param commit - Whether {@link commitFix} follows.
 * @returns The text, with no final newline.
 */
export const formatFix = (fix: SiblingsFix, commit = false): string => {
  const { raised, files, stopped } = fix;
  if (stopped !== undefined) return stopped;
  if (raised.length === 0) return 'No range to raise.';
  return [
    ...raised.map((r) => `${r.field}: ${r.sibling.name} ${r.range} -> ${r.to}`),
    ...(files.length === 0 || commit
      ? []
      : ['', 'Commit this before you release:', ...commitCommands(fix)]),
  ].join('\n');
};

/**
 * Commit what a fix changed, and only that: anything else, staged or not,
 * stays as it was. Runs the repo's git hooks. Does nothing when there is
 * nothing to commit.
 *
 * @param fix - What changed.
 * @param cwd - The package directory; the current directory by default.
 * @throws Error when git refuses, a hook included. The ranges stay raised.
 */
export const commitFix = (fix: SiblingsFix, cwd = process.cwd()): void => {
  const { raised, files } = fix;
  if (files.length === 0) return;
  const git = (...args: string[]) =>
    execFileSync('git', [...args, '--', ...files], { cwd, stdio: 'inherit' });
  try {
    git('add');
    git('commit', '-m', commitMessage(raised));
  } catch (error) {
    throw new Error(
      [
        'The ranges are raised, but git did not commit them. Once it can:',
        ...commitCommands(fix),
      ].join('\n'),
      { cause: error },
    );
  }
};
