/**
 * Expands npm workspace patterns into package directories as npm 11's
 * `@npmcli/map-workspaces` does, ported onto `glob` 15 and `minimatch` 11;
 * reads the file system. Deliberate differences from npm: an emptied pattern
 * (`/`, `./`) matches nothing, where npm globs the file system root; a
 * negated `.` that survives excludes nothing, where npm's glob 13 throws;
 * and two directories with the same package name are not an error here, as
 * they are in npm.
 *
 * Ported from https://github.com/npm/map-workspaces/blob/main/lib/index.js
 * under its license:
 *
 * ISC License. Copyright npm, Inc.
 *
 * Permission to use, copy, modify, and/or distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND NPM DISCLAIMS ALL WARRANTIES WITH
 * REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
 * AND FITNESS. IN NO EVENT SHALL NPM BE LIABLE FOR ANY SPECIAL, DIRECT,
 * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
 * LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE
 * OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
 * PERFORMANCE OF THIS SOFTWARE.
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
    // An emptied pattern matches nothing (see the module doc).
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
 * Resolve workspace patterns to package directories as npm does (with the
 * differences the module doc lists): patterns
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
