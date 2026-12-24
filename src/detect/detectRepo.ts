/**
 * Detects a repo's shape and each package's kinds, `bin`, template status
 * and releases from the `package.json` files and layout it already has; reads the
 * file system.
 *
 * @module
 */
import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import {
  detectKinds,
  hasApi,
  hasBin,
  isTemplatePackage,
  makesReleases,
} from './kinds.ts';
import { readManifest, workspacePatterns } from './manifest.ts';
import type { DetectedPackage, Detection } from './schema.ts';
import { resolveWorkspaceDirs } from './workspaces.ts';

const viteConfigPattern = /^vite\.config\.[cm]?[jt]s$/;

const detectPackage = async (
  root: string,
  dir: string,
): Promise<DetectedPackage> => {
  const path = join(root, dir);
  const manifest = await readManifest(path);
  const files = await readdir(path);
  const kinds = detectKinds({
    dir,
    manifest,
    hasViteConfig: files.some((f) => viteConfigPattern.test(f)),
  });
  const template = isTemplatePackage(files);
  return {
    dir,
    name: manifest.name,
    kinds,
    bin: hasBin(manifest),
    api: hasApi(manifest),
    template,
    releases: makesReleases({ kinds, template, manifest }),
  };
};

/**
 * Detect a repo. Nothing is declared: a root `package.json` with `workspaces`
 * makes the `workspaces` shape, otherwise `root`, and each package's kinds
 * come from facts it states.
 *
 * @param root - The repo root; defaults to the current directory.
 * @returns The repo's shape and its packages.
 * @throws Error when the root or a workspace package has no valid `package.json`.
 */
export const detectRepo = async (root = '.'): Promise<Detection> => {
  const absRoot = resolve(root);
  const patterns = workspacePatterns(await readManifest(absRoot));
  if (patterns === undefined)
    return {
      root: absRoot,
      shape: 'root',
      packages: [await detectPackage(absRoot, '.')],
    };
  const dirs = await resolveWorkspaceDirs(absRoot, patterns);
  return {
    root: absRoot,
    shape: 'workspaces',
    packages: await Promise.all(dirs.map((d) => detectPackage(absRoot, d))),
  };
};
