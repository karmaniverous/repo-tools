/**
 * Test helper: layers and templates for catalog tests; pure.
 *
 * @module
 */
import type { Template } from '../sync/discover.ts';
import type { Extension } from '../sync/extension.ts';
import type { Folder } from '../sync/folders.ts';

/** A layer that replaces and seeds nothing else. */
export const layer = (name: string, replaces: string[] = []): Extension => ({
  name,
  templates: `/${name}`,
  replaces,
  replacesScripts: [],
  seeds: [],
  tokens: {},
});

/** A template in one of the layers' folders. */
export const t = (
  layerIndex: number,
  folder: Folder,
  dest: string,
  content = '',
  replacesScripts: string[] = [],
): Template => ({
  layer: layerIndex,
  replacesScripts,
  folder,
  source: `L${String(layerIndex)}: templates/${folder}/${dest}`,
  dest,
  content,
});

/** One layer. */
export const one = [layer('L0')];
/** Two layers, the later one with `replaces`. */
export const two = (replaces: string[] = []) => [
  layer('L0'),
  layer('L1', replaces),
];
