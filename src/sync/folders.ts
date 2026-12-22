/**
 * The template folders, in the fixed order their parts compose, and which
 * of them a detected repo gets. Pure.
 *
 * @module
 */
import { z } from 'zod';

import type { Detection } from '../detect/schema.ts';

/** The template folders under `templates/`, in composition order: every repo, then its shape, then each kind; `root-library` is a repo that is one published package. */
export const folderSchema = z.enum([
  'base',
  'root',
  'workspaces',
  'library',
  'root-library',
  'service',
  'app',
]);

/** A template folder. */
export type Folder = z.infer<typeof folderSchema>;

/** The folders in composition order. */
export const folderOrder: readonly Folder[] = folderSchema.options;

/**
 * The folders a repo gets: `base`, its shape's folder, and the folder of
 * every kind some package has; a repo that is one published package gets
 * `root-library` too. A template package contributes no kinds.
 *
 * @param detection - The repo's detection.
 * @returns The folders, in composition order.
 */
export const foldersFor = ({ shape, packages }: Detection): Folder[] => {
  const kinds = new Set<string>(
    packages.filter((p) => !p.template).flatMap((p) => p.kinds),
  );
  return folderOrder.filter(
    (folder) =>
      folder === 'base' ||
      folder === shape ||
      kinds.has(folder) ||
      (folder === 'root-library' && shape === 'root' && kinds.has('library')),
  );
};
