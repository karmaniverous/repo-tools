/**
 * Builds the catalog of destinations from every layer's templates, checks
 * the layering rules, and picks what a given repo gets. Pure.
 *
 * Rules: one whole file per destination and layer, and a later layer ships
 * one of an earlier layer's only when it names it in `replaces`; a seeded
 * file may come from several folders and layers, and the last one a repo
 * gets wins; every `replaces` entry replaces a whole file an earlier layer
 * ships; every `seeds` entry is a whole file its layer ships and no
 * earlier layer ships as one kept in sync;
 * `package.json` templates name a script twice only when a later layer lists
 * it in `replacesScripts`, and every entry there replaces one; merged JSON
 * templates parse.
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
import { composePackageTemplate, scriptNamesOf } from './managedKeys.ts';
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

const checkWhole = (
  { dest, templates }: Destination,
  layers: readonly Extension[],
): void => {
  templates.forEach((t, i) => {
    const sameLayer = templates.slice(0, i).find((e) => e.layer === t.layer);
    if (sameLayer !== undefined)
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

const checkSeeds = (
  templates: readonly Template[],
  layers: readonly Extension[],
): void => {
  layers.forEach((layer, index) => {
    for (const dest of layer.seeds) {
      const shippers = templates
        .filter((t) => t.dest === dest)
        .map((t) => t.layer);
      if (
        ownershipOf(dest) !== 'whole' ||
        !shippers.includes(index) ||
        shippers.some((l) => l < index && !layers[l].seeds.includes(dest))
      )
        throw new Error(
          `${layer.name} seeds ${dest}, but it must ship ${dest} itself, as a whole file no earlier layer keeps in sync`,
        );
    }
  });
};

const checkReplacedScripts = (
  catalog: readonly Destination[],
  layers: readonly Extension[],
): void => {
  if (layers.every((layer) => layer.replacesScripts.length === 0)) return;
  const named = catalog
    .filter((d) => d.ownership === 'managed-keys')
    .flatMap((d) => d.templates)
    .flatMap((t) => scriptNamesOf(t).map((name) => ({ name, layer: t.layer })));
  layers.forEach((layer, index) => {
    for (const name of layer.replacesScripts) {
      const by = named.filter((n) => n.name === name).map((n) => n.layer);
      if (!by.includes(index) || !by.some((l) => l < index))
        throw new Error(
          `${layer.name} replaces the script "${name}", but it must name it itself and replace one an earlier layer names`,
        );
    }
  });
};

const checkContent = (
  { dest, ownership, templates }: Destination,
  inEveryPackage: readonly Template[],
): void => {
  // A repo has one shape, so only the templates it can get together compose.
  if (ownership === 'managed-keys')
    for (const shape of shapeSchema.options)
      composePackageTemplate(
        // A package's file spelled out in a root folder also gets the package folders' parts.
        (dest === 'package.json' || dest.startsWith(packagePlaceholder)
          ? templates
          : [...templates, ...inEveryPackage].sort(byComposition)
        ).filter((t) => isFolderOf(t.folder, shape)),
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
  checkSeeds(templates, layers);
  const seeds = new Set(layers.flatMap((layer) => layer.seeds));
  const grouped = new Map<string, Template[]>();
  for (const t of templates)
    grouped.set(t.dest, [...(grouped.get(t.dest) ?? []), t]);
  const catalog = [...grouped.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([dest, ts]) => ({
      dest,
      ownership: seeds.has(dest) ? 'seeded' : ownershipOf(dest),
      templates: [...ts].sort(byComposition),
    }));
  const inEveryPackage = grouped.get(`${packagePlaceholder}package.json`) ?? [];
  for (const d of catalog) {
    if (d.ownership === 'whole') checkWhole(d, layers);
    checkContent(d, inEveryPackage);
  }
  checkReplaces(catalog, layers);
  checkReplacedScripts(catalog, layers);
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

/** What a root folder and a package folder write to one destination: parts compose, and a whole file every package gets can't have a rival. Over a seeded one, the root folder's wins, being the more specific, unless a later layer seeds the package folder's. */
const join = (fromRoot: Destination, fromPackage: Destination): Destination => {
  const [a] = fromRoot.templates;
  const [b] = fromPackage.templates;
  switch (fromPackage.ownership) {
    case 'whole':
      throw new Error(
        `${fromRoot.dest} is shipped twice: by ${a.source} and by ${b.source}`,
      );
    case 'seeded':
      return fromRoot.ownership === 'seeded' && b.layer > a.layer
        ? fromPackage
        : fromRoot;
    default:
      return {
        ...fromRoot,
        templates: [...fromRoot.templates, ...fromPackage.templates].sort(
          byComposition,
        ),
      };
  }
};

/** Leaves one destination per path, such as a service's `package.json`. */
const joinShared = (destinations: readonly Destination[]): Destination[] => {
  const joined = new Map<string, Destination>();
  for (const d of destinations) {
    const earlier = joined.get(d.dest);
    joined.set(d.dest, earlier === undefined ? d : join(earlier, d));
  }
  return [...joined.values()];
};

/**
 * The destinations a repo gets, at its root and in each workspace package:
 * each one's templates in the folders that apply there.
 *
 * @param catalog - The checked catalog.
 * @param detection - The repo's detection.
 * @returns The repo's destinations: the root's, then each package's.
 * @throws Error when a root folder and a package folder give a package the same whole file.
 */
export const selectFor = (
  catalog: readonly Destination[],
  detection: Detection,
): Destination[] => {
  const rootFolders = foldersFor(detection);
  const isPackages = (d: Destination) => d.dest.startsWith(packagePlaceholder);
  return joinShared([
    ...catalog.flatMap((d) => inFolders(d, rootFolders)),
    ...detection.packages.flatMap((p) => {
      const folders = packageFoldersFor(p);
      return catalog
        .filter(isPackages)
        .flatMap((d) => inFolders(d, folders))
        .map((d) => placeInPackage(d, p.dir));
    }),
  ]);
};
