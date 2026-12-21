/**
 * How `repo-tools sync` owns a destination, decided by its path alone. Pure.
 *
 * - **managed block:** `.gitignore`, `.prettierignore` and `AGENTS.md`;
 *   the repo's lines outside the markers are its own.
 * - **managed keys:** `package.json`; only the scripts the template names.
 * - **merged JSON:** `.vscode/*.json` at the root; the repo may add keys.
 * - **seeded:** each preset's config file at the root; written once, then
 *   the repo's.
 * - **whole file:** everything else.
 *
 * @module
 */
import { z } from 'zod';

/** The five ways `sync` owns a destination. */
export const ownershipSchema = z.enum([
  'whole',
  'managed-block',
  'managed-keys',
  'merged-json',
  'seeded',
]);

/** How `sync` owns a destination. */
export type Ownership = z.infer<typeof ownershipSchema>;

const managedBlockNames: ReadonlySet<string> = new Set([
  '.gitignore',
  '.prettierignore',
  'AGENTS.md',
]);

/** Each preset's config file: the repo's own once written. */
const seededPaths: ReadonlySet<string> = new Set([
  '.release-it.ts',
  'eslint.config.ts',
  'knip.config.ts',
  'lefthook.yml',
  'rollup.config.ts',
  'tsconfig.json',
  'typedoc.json',
  'vitest.config.ts',
]);

const mergedJsonPattern = /^\.vscode\/[^/]+\.json$/;

/**
 * How a destination is owned.
 *
 * @param dest - The destination, relative to the repo root, with `/` separators.
 * @returns Its ownership.
 */
export const ownershipOf = (dest: string): Ownership => {
  const name = dest.slice(dest.lastIndexOf('/') + 1);
  if (managedBlockNames.has(name)) return 'managed-block';
  if (name === 'package.json') return 'managed-keys';
  if (mergedJsonPattern.test(dest)) return 'merged-json';
  if (seededPaths.has(dest)) return 'seeded';
  return 'whole';
};
