/**
 * Expands npm workspace patterns into package directories exactly as npm
 * does, by porting `@npmcli/map-workspaces` onto the same `glob` and
 * `minimatch`; reads the file system.
 *
 * Ported from `@npmcli/map-workspaces` (ISC, npm, Inc.):
 * https://github.com/npm/map-workspaces/blob/main/lib/index.js
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';

import { glob } from 'glob';
import { minimatch } from 'minimatch';

/**
 * npm's `appendNegatedPatterns`: an odd run of leading `!` negates; a leading
 * `/` or `./` is dropped; a later positive pattern that a negation matches
 * cancels that negation; positive patterns a remaining negation matches are
 * dropped.
 */
const splitPatterns = (
  all: string[],
): { patterns: string[]; negated: string[] } => {
  const patterns: string[] = [];
  const negated: string[] = [];
  for (const raw of all) {
    const bangs = /^!+/.exec(raw)?.[0].length ?? 0;
    const pattern = raw.slice(bangs).replace(/^\.?\/+/, '');
    if (bangs % 2 === 1) {
      negated.push(pattern);
      continue;
    }
    // npm's loop: a splice skips the element after it, kept for parity.
    for (let i = 0; i < negated.length; ++i)
      if (minimatch(pattern, negated[i])) negated.splice(i, 1);
    // Deliberate divergence: npm globs an emptied pattern ('/' or './') as
    // the file system root, which gives the repo root on Linux and nothing
    // on Windows. It matches nothing here, on every OS.
    if (pattern !== '') patterns.push(pattern);
  }
  for (const n of negated)
    for (const p of minimatch.match(patterns, n))
      patterns.splice(patterns.indexOf(p), 1);
  return { patterns, negated };
};

/** npm's `getGlobPattern`: `\` reads as `/`, and a pattern matches folders only. */
const folderPattern = (pattern: string): string => {
  const p = pattern.replace(/\\/g, '/');
  return p.endsWith('/') ? p : `${p}/`;
};

/**
 * Resolve workspace patterns to package directories as npm does: patterns
 * split as `splitPatterns` says, remaining negations excluding wherever they
 * sit, `node_modules` never searched, and a matched directory with no
 * `package.json` skipped.
 *
 * @param root - The repo root.
 * @param patterns - The root manifest's workspace patterns.
 * @returns Directories relative to `root`, with `/` separators (`.` for the
 * root itself), sorted.
 */
export const resolveWorkspaceDirs = async (
  root: string,
  patterns: string[],
): Promise<string[]> => {
  const split = splitPatterns(patterns);
  const matches = await glob(split.patterns.map(folderPattern), {
    cwd: root,
    ignore: ['**/node_modules/**', ...split.negated],
  });
  // npm keeps a match only if some positive pattern partially matches it.
  const kept = matches.filter((m) =>
    split.patterns.some((p) =>
      minimatch(m, p, { partial: true, windowsPathsNoEscape: true }),
    ),
  );
  const dirs = new Set(
    kept
      .map((m) => join(root, m))
      .filter((abs) => existsSync(join(abs, 'package.json')))
      .map((abs) => relative(root, abs).replaceAll('\\', '/') || '.'),
  );
  return [...dirs].sort((a, b) => a.localeCompare(b));
};
