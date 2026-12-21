/**
 * Expands npm workspace patterns into package directories (each holding a
 * `package.json`) the way npm itself does; reads the file system.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import picomatch from 'picomatch';
import { glob } from 'tinyglobby';

/**
 * Split workspace patterns into positive and negated ones, as npm's
 * `@npmcli/map-workspaces` does: an odd run of leading `!` negates; a leading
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
      if (picomatch(negated[i] ?? '')(pattern)) negated.splice(i, 1);
    // npm globs an emptied pattern ('./') as '/', which matches no package.
    if (pattern !== '') patterns.push(pattern);
  }
  for (const n of negated) {
    const isMatch = picomatch(n);
    for (const p of patterns.filter((q) => isMatch(q)))
      patterns.splice(patterns.indexOf(p), 1);
  }
  return { patterns, negated };
};

/**
 * Resolve workspace patterns to package directories, with npm's semantics
 * (see `splitPatterns`): every remaining negation excludes wherever it sits in
 * the list, `\` reads as `/`, and a matched directory with no `package.json`
 * is skipped.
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
  const dirs = await glob(
    split.patterns.map((p) => p.replaceAll('\\', '/').replace(/\/?$/, '/')),
    {
      cwd: root,
      onlyDirectories: true,
      expandDirectories: false,
      ignore: ['**/node_modules/**'],
    },
  );
  const excluded = picomatch(split.negated.map((n) => n.replace(/\/$/, '')));
  return dirs
    .map((d) => d.replace(/\/$/, ''))
    .filter((d) => !excluded(d) && existsSync(join(root, d, 'package.json')))
    .sort((a, b) => a.localeCompare(b));
};
