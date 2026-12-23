/**
 * Reads every template of every layer: walks each layer's `templates/`
 * folder (the tree is the manifest), maps each file to its folder and
 * destination, and renders its tokens; reads the file system.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import type { Extension } from './extension.ts';
import {
  type Folder,
  folderSchema,
  isFolderOf,
  isPackageFolder,
} from './folders.ts';
import { destinationOf } from './names.ts';
import {
  ignorePackagesMark,
  ignorePackagesToken,
  packagePlaceholder,
  packageRootMark,
  packageRootToken,
} from './placement.ts';
import { renderTokens } from './tokens.ts';

/** One template file, read and rendered. */
export interface Template {
  /** The index of the layer that ships it: 0 is `repo-tools`, then each extension in order. */
  layer: number;
  /** The folder it sits in. */
  folder: Folder;
  /** The scripts of earlier layers its layer replaces. */
  replacesScripts: readonly string[];
  /** Where it comes from, for messages: the layer's name and the file's path under `templates/`. */
  source: string;
  /** Where it is written, relative to the repo root, with `/` separators; `<package>/…` in a package folder. */
  dest: string;
  /** Its text, line endings normalised to LF and tokens replaced. */
  content: string;
}

/** Normalise line endings to LF, so a Windows checkout compares equal. */
export const toLf = (text: string): string => text.replace(/\r\n/g, '\n');

const toPosix = (path: string): string => path.split(sep).join('/');

/** The tokens a folder's templates may hold whose values only the repo gives: each stays as it is until a sync places it. */
const placedTokens = (folder: Folder): Record<string, string> => {
  if (isPackageFolder(folder)) return { [packageRootToken]: packageRootMark };
  if (isFolderOf(folder, 'root')) return {};
  return { [ignorePackagesToken]: ignorePackagesMark };
};

const readLayer = async (
  layer: Extension,
  index: number,
  tokens: Readonly<Record<string, string>>,
): Promise<Template[]> => {
  if (!existsSync(layer.templates)) {
    if (index === 0) return [];
    throw new Error(`${layer.name}: no templates folder at ${layer.templates}`);
  }
  const entries = await readdir(layer.templates, {
    recursive: true,
    withFileTypes: true,
  });
  const files = entries
    .filter((e) => e.isFile())
    .map((e) => toPosix(relative(layer.templates, join(e.parentPath, e.name))))
    .sort();
  return Promise.all(
    files.map(async (file) => {
      const source = `${layer.name}: templates/${file}`;
      const slash = file.indexOf('/');
      const folder = folderSchema.safeParse(file.slice(0, slash));
      if (slash === -1 || !folder.success)
        throw new Error(
          `${source}: a template must sit in one of the folders ${folderSchema.options.join(', ')}`,
        );
      const inPackage = isPackageFolder(folder.data);
      const text = await readFile(join(layer.templates, file), 'utf8');
      return {
        layer: index,
        replacesScripts: layer.replacesScripts,
        folder: folder.data,
        source,
        dest: `${inPackage ? packagePlaceholder : ''}${destinationOf(file.slice(slash + 1))}`,
        content: renderTokens(
          toLf(text),
          { ...tokens, ...placedTokens(folder.data) },
          source,
        ),
      };
    }),
  );
};

/**
 * Read every template of every layer. `repo-tools` with no `templates/`
 * folder ships nothing; an extension without one is an error.
 *
 * @param layers - The layers, `repo-tools`' own first.
 * @returns Every template, by layer, then by path.
 * @throws Error when an extension's templates folder is missing, or a template sits outside the known folders or holds an unknown token.
 */
export const discoverTemplates = async (
  layers: readonly Extension[],
): Promise<Template[]> => {
  const tokens = Object.assign({}, ...layers.map((l) => l.tokens)) as Record<
    string,
    string
  >;
  return (
    await Promise.all(layers.map((layer, i) => readLayer(layer, i, tokens)))
  ).flat();
};
