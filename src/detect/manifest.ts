/**
 * Reads and validates the `package.json` fields `repo-tools` relies on
 * (`name`, `version`, `private`, `workspaces`, `bin`, `scripts`,
 * `publishConfig`, dependencies); reads the file system.
 *
 * @module
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

const dependencyMapSchema = z.record(z.string(), z.string());

/** The `package.json` fields `repo-tools` reads; other fields pass through untouched. */
const packageManifestSchema = z.looseObject({
  name: z.string().optional(),
  version: z.string().optional(),
  private: z.boolean().optional(),
  workspaces: z
    .union([
      z.array(z.string()),
      z.looseObject({ packages: z.array(z.string()) }),
    ])
    .optional(),
  bin: z.union([z.string(), z.record(z.string(), z.string())]).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
  publishConfig: z.looseObject({ registry: z.string().optional() }).optional(),
  dependencies: dependencyMapSchema.optional(),
  devDependencies: dependencyMapSchema.optional(),
  optionalDependencies: dependencyMapSchema.optional(),
  peerDependencies: dependencyMapSchema.optional(),
});

/** The `package.json` fields `repo-tools` reads. */
export type PackageManifest = z.infer<typeof packageManifestSchema>;

/**
 * Read and validate the `package.json` in `dir`.
 *
 * @param dir - The package directory.
 * @returns The validated manifest.
 * @throws Error naming the file when it is missing, is not JSON, or fails the schema.
 */
export const readManifest = async (dir: string): Promise<PackageManifest> => {
  const path = join(dir, 'package.json');
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new Error(`Cannot read ${path}`, { cause: error });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON`, { cause: error });
  }
  const parsed = packageManifestSchema.safeParse(json);
  if (!parsed.success)
    throw new Error(`${path} is invalid:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

/**
 * The workspace patterns a manifest declares, in either npm's array form or
 * the `{ packages }` object form; `undefined` when it declares none.
 *
 * @param manifest - The root manifest.
 * @returns The patterns, or `undefined` when the manifest has no `workspaces` key.
 */
export const workspacePatterns = (
  manifest: PackageManifest,
): string[] | undefined => {
  const { workspaces } = manifest;
  if (workspaces === undefined) return undefined;
  return Array.isArray(workspaces) ? workspaces : workspaces.packages;
};
