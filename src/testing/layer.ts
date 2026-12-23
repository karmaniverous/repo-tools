/**
 * Test helper: builds a layer over a templates folder in a temp repo, so
 * sync tests run on fixture templates rather than the shipped ones; pure.
 *
 * @module
 */
import { join } from 'node:path';

import type { Extension } from '../sync/extension.ts';

/**
 * A layer whose templates are `templates/` under `root`.
 *
 * @param root - The directory that holds the `templates/` folder.
 * @param overrides - Any other fields.
 * @returns The layer.
 */
export const testLayer = (
  root: string,
  overrides: Partial<Extension> = {},
): Extension => ({
  name: 'test',
  templates: join(root, 'templates'),
  replaces: [],
  replacesScripts: [],
  seeds: [],
  tokens: { ciMajor: '1' },
  ...overrides,
});
