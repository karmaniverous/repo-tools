/**
 * The template folders, in the fixed order their parts compose, and which
 * of them a detected repo gets, at its root and in each workspace package.
 * Pure.
 *
 * @module
 */
import { z } from 'zod';

import { isPublished } from '../detect/kinds.ts';
import {
  type DetectedPackage,
  type Detection,
  type Shape,
  shapeSchema,
} from '../detect/schema.ts';

/**
 * The template folders under `templates/`, in composition order. Written at
 * the repo root: every repo, then its shape, then each kind, then one that
 * publishes an API, then a shape that publishes, and one that publishes an
 * API. Written in each workspace package: every package, then a published
 * one, then one published with an API.
 */
export const folderSchema = z.enum([
  'base',
  'root',
  'workspaces',
  'library',
  'service',
  'app',
  'api',
  'root-library',
  'workspaces-library',
  'root-api',
  'workspaces-api',
  'package',
  'package-library',
  'package-api',
]);

/** A template folder. */
export type Folder = z.infer<typeof folderSchema>;

/** The folders in composition order. */
export const folderOrder: readonly Folder[] = folderSchema.options;

const packageFolders: ReadonlySet<Folder> = new Set([
  'package',
  'package-library',
  'package-api',
]);

/**
 * Whether a folder's templates are written in each workspace package rather
 * than at the root.
 *
 * @param folder - The folder.
 * @returns `true` for `package`, `package-library` and `package-api`.
 */
export const isPackageFolder = (folder: Folder): boolean =>
  packageFolders.has(folder);

/**
 * Whether a repo of a shape can get a folder: any folder but another
 * shape's.
 *
 * @param folder - The folder.
 * @param shape - The shape.
 * @returns `false` when the folder belongs to another shape.
 */
export const isFolderOf = (folder: Folder, shape: Shape): boolean =>
  !shapeSchema.options.some(
    (other) => other !== shape && folder.split('-')[0] === other,
  );

/** Whether a package is published with an API to document. */
const isDocumented = (pkg: DetectedPackage): boolean =>
  isPublished(pkg) && pkg.api;

/**
 * The folders a repo's root gets: `base`, its shape's folder, the folder of
 * every kind some package has, `<shape>-library` when some package is
 * published, and `api` and `<shape>-api` when one is published with an API
 * to document. A template package contributes no kinds.
 *
 * @param detection - The repo's detection.
 * @returns The folders, in composition order.
 */
export const foldersFor = ({ shape, packages }: Detection): Folder[] => {
  const own = packages.filter((p) => !p.template);
  const names = new Set<string>([
    'base',
    shape,
    ...own.flatMap((p) => p.kinds),
    ...(own.some(isPublished) ? [`${shape}-library`] : []),
    ...(own.some(isDocumented) ? ['api', `${shape}-api`] : []),
  ]);
  return folderOrder.filter((folder) => names.has(folder));
};

/**
 * The folders a workspace package gets: `package`, `package-library` when it
 * is published, and `package-api` when that is with an API to document. The root package and template packages get none.
 *
 * @param pkg - The package.
 * @returns The folders, in composition order.
 */
export const packageFoldersFor = (pkg: DetectedPackage): Folder[] =>
  pkg.dir === '.' || pkg.template
    ? []
    : [
        'package',
        ...(isPublished(pkg) ? (['package-library'] as const) : []),
        ...(isDocumented(pkg) ? (['package-api'] as const) : []),
      ];
