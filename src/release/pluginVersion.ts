/**
 * Keeps the version in an OpenClaw plugin manifest the package's own.
 * Reads `package.json` and rewrites `openclaw.plugin.json`.
 *
 * @module
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { applyEdits, modify } from 'jsonc-parser';

import { readManifest } from '../detect/manifest.ts';

/** The plugin manifest a package may ship beside its `package.json`. */
export const pluginManifest = 'openclaw.plugin.json';

/**
 * Write the package's version into its plugin manifest, leaving the rest of
 * the file as it is.
 *
 * @param cwd - The package directory; the current directory by default.
 * @throws Error when either file is missing, or `package.json` has no version.
 */
export const writePluginVersion = async (cwd = '.'): Promise<void> => {
  const dir = resolve(cwd);
  const { version } = await readManifest(dir);
  if (version === undefined)
    throw new Error(`${join(dir, 'package.json')} has no version`);
  const path = join(dir, pluginManifest);
  const text = await readFile(path, 'utf8');
  await writeFile(
    path,
    applyEdits(
      text,
      modify(text, ['version'], version, {
        formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' },
      }),
    ),
  );
};
