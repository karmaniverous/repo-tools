/**
 * Builds the catalog of destinations from every layer's templates, checks
 * the layering rules, and picks what a given repo gets. Pure.
 *
 * Rules: one whole (or seeded) file per destination, unless a later layer
 * names it in `replaces`; every `replaces` entry replaces a whole file an
 * earlier layer ships; `package.json` templates never name a script twice;
 * merged JSON templates parse.
 *
 * @module
 */
import type { Template } from './discover';
import type { Extension } from './extension';
import { type Folder, folderOrder } from './folders';
import { parseJson } from './json';
import { composePackageTemplate } from './managedKeys';
import { type Ownership, ownershipOf } from './ownership';

/** One destination and the templates that write it, in composition order. */
export interface Destination {
  /** Where it is written, relative to the repo root. */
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
  { dest, templates }: Destination,
  layers: readonly Extension[],
): void => {
  templates.forEach((t, i) => {
    const earlier = templates.slice(0, i);
    const sameLayer = earlier.find((e) => e.layer === t.layer);
    if (sameLayer !== undefined)
      throw new Error(
        `${dest} is shipped twice: by ${sameLayer.source} and by ${t.source}`,
      );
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
      if (
        found === undefined ||
        found.ownership !== 'whole' ||
        !own ||
        !earlier
      )
        throw new Error(
          `${layer.name} replaces ${dest}, but it must ship ${dest} itself and replace a whole file an earlier layer ships`,
        );
    }
  });
};

const checkContent = ({ ownership, templates }: Destination): void => {
  if (ownership === 'managed-keys') composePackageTemplate(templates);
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

/**
 * The destinations a repo gets: each one's templates in the repo's folders;
 * for a whole or seeded file, only the last (a replacement wins).
 *
 * @param catalog - The checked catalog.
 * @param folders - The repo's folders.
 * @returns The repo's destinations.
 */
export const selectFor = (
  catalog: readonly Destination[],
  folders: readonly Folder[],
): Destination[] =>
  catalog.flatMap((d) => {
    const templates = d.templates.filter((t) => folders.includes(t.folder));
    if (templates.length === 0) return [];
    return [
      {
        ...d,
        templates: singleWriter.has(d.ownership)
          ? templates.slice(-1)
          : templates,
      },
    ];
  });
