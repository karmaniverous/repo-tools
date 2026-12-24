/**
 * `createKnipConfig`: a knip config for every package Detection finds, so a
 * workspaces repo needs no entry per package. Each workspace's entry and
 * project globs are kept only when they match a file (knip hints at any
 * that don't), an export used only in its own file isn't reported, and a file
 * isn't taken for a test because of its folder; the repo's overrides then
 * merge in, workspace by workspace.
 * Reads the file system.
 *
 * @module
 */
import { glob } from 'glob';
import type { KnipConfig } from 'knip';
import { z } from 'zod';

import { detectRepo } from '../detect/detectRepo.ts';
import { type PackageManifest, readManifest } from '../detect/manifest.ts';
import type { DetectedPackage } from '../detect/schema.ts';
import { parseOrThrow } from '../util/parseOrThrow.ts';

/** One knip workspace's settings: knip's own shape, left loose. */
const workspaceSchema = z.record(z.string(), z.unknown());

/** Options for {@link createKnipConfig}. */
export const knipOptionsSchema = z.strictObject({
  /** The repo root; the current directory by default. */
  root: z.string().default('.'),
  /** Settings per workspace directory (`.` for the root), merged over the generated ones: arrays join, other values replace. */
  overrides: z.record(z.string(), workspaceSchema).default({}),
});

/** Options for {@link createKnipConfig}, as written. */
export type KnipOptions = z.input<typeof knipOptionsSchema>;

type Workspace = z.infer<typeof workspaceSchema>;

/** Entry candidates: the package entry, each CLI, and an app's `main`. */
const entryGlobs = ['src/index.{ts,tsx}', 'src/cli/*/index.ts', 'src/main.tsx'];

/** Project candidates: every source file, the package's scripts, and root config files. */
const projectGlobs = [
  'src/**/*.{ts,tsx}',
  'scripts/**/*.{ts,mts,cts,js,mjs,cjs}',
  '*.{ts,mts,cts}',
];

/**
 * What knip's Node.js plugin takes for an entry. When a script runs
 * `node --test`, it adds every file in a `test/` folder, as Node does when it
 * is given no files; the second glob takes out those that aren't tests by name.
 */
const nodeEntries = [
  'server.js',
  '!**/test/**/!(*{.,-,_}test|test-*|test).{cjs,mjs,js,cts,mts,ts}',
];

/** The globs that match at least one file under `cwd`. */
const matching = async (globs: string[], cwd: string): Promise<string[]> => {
  const found = await Promise.all(
    globs.map(async (pattern) => {
      const files = await glob(pattern, { cwd, ignore: 'node_modules/**' });
      return files.length > 0 ? pattern : undefined;
    }),
  );
  return found.filter((pattern) => pattern !== undefined);
};

/** What a package's Rollup build loads to read a TypeScript config: `repo-tools` brings it, so the package doesn't list it. */
const configPlugin = '@rollup/plugin-typescript';

/** Whether a package lists {@link configPlugin}, so that there is nothing for knip to ignore. */
const listsConfigPlugin = (manifest: PackageManifest): boolean =>
  [
    manifest.dependencies,
    manifest.devDependencies,
    manifest.optionalDependencies,
    manifest.peerDependencies,
  ].some((listed) => listed !== undefined && configPlugin in listed);

const generated = async (root: string, pkg: DetectedPackage) => {
  const cwd = `${root}/${pkg.dir}`;
  const workspace: Workspace = {};
  // The root lists repo-tools, which knip accepts there; a package doesn't.
  if (pkg.dir !== '.') {
    const manifest = await readManifest(cwd);
    if (
      Object.values(manifest.scripts ?? {}).some((script) =>
        script.includes('--configPlugin'),
      ) &&
      ![manifest, await readManifest(root)].some(listsConfigPlugin)
    )
      workspace.ignoreDependencies = [configPlugin];
  }
  const entry = await matching(entryGlobs, cwd);
  const project = await matching(projectGlobs, cwd);
  if (entry.length > 0) workspace.entry = entry;
  if (project.length > 0) workspace.project = project;
  return workspace;
};

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

/** `override` over `base`: arrays join without repeats, other values replace. */
const merge = (base: Workspace, override: Workspace = {}): Workspace => {
  const merged = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const current = merged[key];
    if (isList(current) && isList(value)) {
      const joined: unknown[] = [...current, ...value];
      merged[key] = [...new Set(joined)];
    } else merged[key] = value;
  }
  return merged;
};

/**
 * Build a repo's knip config from what Detection finds. An export used only
 * in its own file isn't reported, and a file in a `test/` folder is an entry
 * only when it is a test.
 *
 * @param options - The repo root and per-workspace overrides.
 * @returns The knip config: one workspace in the `root` shape, the root and every package in the `workspaces` shape. A template package is left to knip's defaults, or gets only its override.
 * @throws Error on an unknown option, or an override for a workspace that doesn't exist.
 *
 * @example
 * ```ts
 * export default () => createKnipConfig({ overrides: { '.': { entry: ['scripts/*.ts'] } } });
 * ```
 */
export const createKnipConfig = async (
  options: KnipOptions = {},
): Promise<KnipConfig> => {
  const { root, overrides } = parseOrThrow(
    knipOptionsSchema,
    options,
    'createKnipConfig',
  );
  const detection = await detectRepo(root);
  const { packages } = detection;
  const dirs = new Set(['.', ...packages.map((pkg) => pkg.dir)]);
  const unknown = Object.keys(overrides).filter((dir) => !dirs.has(dir));
  if (unknown.length > 0)
    throw new Error(`createKnipConfig: no workspace at ${unknown.join(', ')}`);

  const workspaces: Record<string, Workspace> = {};
  if (detection.shape === 'workspaces')
    workspaces['.'] = merge(
      await generated(detection.root, {
        dir: '.',
        kinds: [],
        bin: false,
        api: false,
        template: false,
        releases: false,
      }),
      overrides['.'],
    );
  for (const pkg of packages) {
    const override = overrides[pkg.dir];
    // knip has its own defaults for a workspace the config leaves out.
    if (!pkg.template)
      workspaces[pkg.dir] = merge(
        await generated(detection.root, pkg),
        override,
      );
    else if (Object.hasOwn(overrides, pkg.dir)) workspaces[pkg.dir] = override;
  }
  return {
    ignoreExportsUsedInFile: true,
    node: { entry: nodeEntries },
    ...(detection.shape === 'root' ? workspaces['.'] : { workspaces }),
  };
};
