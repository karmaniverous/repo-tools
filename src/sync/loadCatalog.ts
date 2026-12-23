/**
 * Loads and checks the catalog of every layer's templates, and lets an
 * extender's own tests check its layering without syncing a repo; reads
 * the file system.
 *
 * @module
 */
import { buildCatalog, type Destination } from './catalog.ts';
import { discoverTemplates } from './discover.ts';
import { type Extension, type ExtensionInput, layersOf } from './extension.ts';

/**
 * Read every layer's templates and check the layering rules.
 *
 * @param layers - The layers, `repo-tools`' own first.
 * @returns The catalog, one entry per destination.
 * @throws Error naming the files involved when a template or layer breaks a rule.
 */
export const loadCatalog = async (
  layers: readonly Extension[],
): Promise<Destination[]> =>
  buildCatalog(await discoverTemplates(layers), layers);

/**
 * Check extensions layered on `repo-tools`' own templates: folders, tokens,
 * duplicates, what `replaces`, `replacesScripts` and `seeds` list, and
 * template content. An extender's
 * tests call it to prove its layering.
 *
 * @param extensions - The extensions, in the order they layer.
 * @returns Every destination the layers write, sorted.
 * @throws Error naming the files involved when a rule is broken.
 */
export const checkExtensions = async (
  extensions: readonly ExtensionInput[],
): Promise<string[]> =>
  (await loadCatalog(layersOf(extensions))).map((d) => d.dest);
