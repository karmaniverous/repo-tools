/**
 * The extension API: an extender (a package that builds on repo-tools) adds a
 * templates folder layered after `repo-tools`' own, may replace named whole
 * files, managed blocks and scripts, may seed files of its own, and supplies its own tokens.
 *
 * @module
 */
import { isAbsolute, join } from 'node:path';

import { z } from 'zod';

import { findPackageRoot } from './packageRoot.ts';
import { builtInTokens, tokenNamePattern } from './tokens.ts';

/** An extension, as an extender declares it. */
export const extensionSchema = z.object({
  /** The extender's name, used in messages. */
  name: z.string().min(1),
  /** Absolute path of its `templates/` folder, laid out as `repo-tools`' own (`base/`, a shape, a kind). */
  templates: z
    .string()
    .refine((path) => isAbsolute(path), 'must be an absolute path'),
  /** Destinations of `repo-tools`' whole files and managed blocks that its own templates replace. A whole file both ship and it doesn't list is an error; a managed block it doesn't list holds the lines of both. */
  replaces: z.array(z.string().min(1)).default([]),
  /** Scripts of `repo-tools`' `package.json` templates that its own templates replace, or drop with `null`; any other script named twice is an error. */
  replacesScripts: z.array(z.string().min(1)).default([]),
  /** Destinations of its own whole files that `sync` writes once and then leaves to the repo. */
  seeds: z.array(z.string().min(1)).default([]),
  /** Its own tokens; a name `repo-tools` already defines is an error. */
  tokens: z.record(z.string().regex(tokenNamePattern), z.string()).default({}),
});

/** An extension as an extender writes it. */
export type ExtensionInput = z.input<typeof extensionSchema>;

/** A validated extension, with its defaults filled in. */
export type Extension = z.output<typeof extensionSchema>;

/**
 * Validate an extension.
 *
 * @param input - The extension.
 * @returns The extension with its defaults filled in.
 * @throws ZodError when it is invalid.
 */
export const defineExtension = (input: ExtensionInput): Extension =>
  extensionSchema.parse(input);

/** `repo-tools`' own layer: its `templates/` folder and its documented tokens. */
export const repoToolsLayer = (): Extension => ({
  name: '@karmaniverous/repo-tools',
  templates: join(findPackageRoot(), 'templates'),
  replaces: [],
  replacesScripts: [],
  seeds: [],
  tokens: { ...builtInTokens },
});

/**
 * The layers a sync reads, in order: `repo-tools`' own, then each extension.
 *
 * @param extensions - The extensions, in the order they layer.
 * @param base - The first layer; `repo-tools`' own unless a test supplies another.
 * @returns The layers.
 * @throws Error when an extension redefines a token an earlier layer defines.
 */
export const layersOf = (
  extensions: readonly ExtensionInput[],
  base: Extension = repoToolsLayer(),
): Extension[] => {
  const layers = [base, ...extensions.map(defineExtension)];
  const owners = new Map<string, string>();
  for (const layer of layers)
    for (const token of Object.keys(layer.tokens)) {
      const owner = owners.get(token);
      if (owner !== undefined)
        throw new Error(
          `${layer.name} redefines token {{${token}}}, which ${owner} defines`,
        );
      owners.set(token, layer.name);
    }
  return layers;
};
