/**
 * Builds the catalog of destinations from every layer's templates, checks
 * the layering rules, and picks what a given repo gets. Pure.
 *
 * Rules: one whole file per destination and layer, and a later layer ships
 * one of an earlier layer's only when it names it in `replaces`; a seeded
 * file may come from several folders of a layer, and the last one a repo
 * gets wins; every `replaces` entry replaces a whole file an
 * earlier layer ships; `package.json` templates never name a script twice;
 * merged JSON templates parse.
 *
 * @module
 */
import { type Detection, shapeSchema } from '../detect/schema.ts';
import type { Template } from './discover.ts';
import type { Extension } from './extension.ts';
import {
  type Folder,
  folderOrder,
  foldersFor,
  isFolderOf,
  packageFoldersFor,
} from './folders.ts';
import { parseJson } from './json.ts';
import { composePackageTemplate } from './managedKeys.ts';
import { type Ownership, ownershipOf } from './ownership.ts';
import { packagePlaceholder, placeInPackage } from './placement.ts';

/** One destination and the templates that write it, in composition order. */
export interface Destination {
  /** Where it is written, relative to the repo root; in the catalog, a package folder's is `<package>/…`. */
  dest: string;
  /** How it is owned. */
  ownership: Ownership;
  /** Its templates: by layer, then by folder order. */
  templates: Template[];
}

const singleWriter: ReadonlySet<Ownership> = new Set(['whole', 'seeded']);

const byComposition = (a: Template, b: Template): number =>
  a.layer - b.layer ||
  folderOrder.indexOf(a.folder) - folderOrder.indexOf(b.folder);

const checkSingleWriter = (
  { dest, ownership, templates }: Destination,
  layers: readonly Extension[],
): void => {
  templates.forEach((t, i) => {
    const sameLayer = templates.slice(0, i).find((e) => e.layer === t.layer);
    if (sameLayer !== undefined && ownership === 'whole')
      throw new Error(
        `${dest} is shipped twice: by ${sameLayer.source} and by ${t.source}`,
      );
    const earlier = templates.filter((e) => e.layer < t.layer);
    if (earlier.length > 0 && !layers[t.layer].replaces.includes(dest))
      throw new Error(
        `${t.source} ships ${dest}, which ${earlier[0].source} already ships; list it in replaces to replace it`,
      );
  });
};

const checkReplaces = (
  catalog: readonly Destination[],
  layers: readonly Extension[],
): void => {
  layers.forEach((layer, index) => {
    for (const dest of layer.replaces) {
      const found = catalog.find((d) => d.dest === dest);
      const own = found?.templates.some((t) => t.layer === index) ?? false;
      const earlier = found?.templates.some((t) => t.layer < index) ?? false;
      if (found?.ownership !== 'whole' || !own || !earlier)
        throw new Error(
          `${layer.name} replaces ${dest}, but it must ship ${dest} itself and replace a whole file an earlier layer ships`,
        );
    }
  });
};

const checkContent = ({ ownership, templates }: Destination): void => {
  // A repo has one shape, so only the templates it can get together compose.
  if (ownership === 'managed-keys')
    for (const shape of shapeSchema.options)
      composePackageTemplate(
        templates.filter((t) => isFolderOf(t.folder, shape)),
      );
  if (ownership === 'merged-json')
    for (const t of templates) parseJson(t.content, t.source, true);
};

/**
 * Build and check the catalog.
 *
 * @param templates - Every layer's templates.
 * @param layers - The layers, in order.
 * @returns One entry per destination, sorted by destination.
 * @throws Error naming the files involved when a rule is broken.
 */
export const buildCatalog = (
  templates: readonly Template[],
  layers: readonly Extension[],
): Destination[] => {
  const grouped = new Map<string, Template[]>();
  for (const t of templates)
    grouped.set(t.dest, [...(grouped.get(t.dest) ?? []), t]);
  const catalog = [...grouped.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([dest, ts]) => ({
      dest,
      ownership: ownershipOf(dest),
      templates: [...ts].sort(byComposition),
    }));
  for (const d of catalog) {
    if (singleWriter.has(d.ownership)) checkSingleWriter(d, layers);
    checkContent(d);
  }
  checkReplaces(catalog, layers);
  return catalog;
};

/** The templates of the given folders; for a whole or seeded file, only the last. */
const inFolders = (
  destination: Destination,
  folders: readonly Folder[],
): Destination[] => {
  const templates = destination.templates.filter((t) =>
    folders.includes(t.folder),
  );
  if (templates.length === 0) return [];
  return [
    {
      ...destination,
      templates: singleWriter.has(destination.ownership)
        ? templates.slice(-1)
        : templates,
    },
  ];
};

/**
 * The destinations a repo gets, at its root and in each workspace package:
 * each one's templates in the folders that apply there.
 *
 * @param catalog - The checked catalog.
 * @param detection - The repo's detection.
 * @returns The repo's destinations: the root's, then each package's.
 */
export const selectFor = (
  catalog: readonly Destination[],
  detection: Detection,
): Destination[] => {
  const rootFolders = foldersFor(detection);
  const isPackages = (d: Destination) => d.dest.startsWith(packagePlaceholder);
  return [
    ...catalog.flatMap((d) => inFolders(d, rootFolders)),
    ...detection.packages.flatMap((p) => {
      const folders = packageFoldersFor(p);
      return catalog
        .filter(isPackages)
        .flatMap((d) => inFolders(d, folders))
        .map((d) => placeInPackage(d, p.dir));
    }),
  ];
};
