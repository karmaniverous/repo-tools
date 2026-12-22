/**
 * `createRollupConfig`: one ESM build of a package's entry points with their
 * bundled `.d.ts`, and one build per CLI with a Node shebang. Runtime
 * dependencies, peers and Node built-ins stay external, and circular imports
 * inside a bundled dependency aren't warned about; reads the package's
 * `package.json` from the current directory.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join } from 'node:path';

import commonjsPlugin from '@rollup/plugin-commonjs';
import jsonPlugin from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import typescriptPlugin from '@rollup/plugin-typescript';
import type { Plugin, RollupOptions } from 'rollup';
import dtsPlugin from 'rollup-plugin-dts';
import { z } from 'zod';

import { parseOrThrow } from '../util/parseOrThrow.ts';

const sourceMapSchema = z.record(z.string().min(1), z.string().min(1));

/** Options for {@link createRollupConfig}. */
export const rollupOptionsSchema = z
  .strictObject({
    /** Entry name to source file: `{ index: 'src/index.ts' }` builds `dist/index.js` and `dist/index.d.ts`. */
    entries: sourceMapSchema.default({}),
    /** CLI name to source file: `{ foo: 'src/cli/foo/index.ts' }` builds `dist/cli/foo/index.js`. */
    bin: sourceMapSchema.default({}),
    /** Makes the package's own plugins, once per build that writes JavaScript; they run before the preset's. */
    plugins: z
      .custom<() => Plugin[]>((value) => typeof value === 'function', {
        error: 'a function that returns plugins',
      })
      .default(() => () => []),
    /** The output directory. */
    outDir: z.string().default('dist'),
    /** The tsconfig the builds compile with. */
    tsconfig: z.string().default('./tsconfig.json'),
  })
  .refine(
    ({ entries, bin }) =>
      Object.keys(entries).length + Object.keys(bin).length > 0,
    'at least one entry or bin is required',
  );

/** Options for {@link createRollupConfig}, as written. */
export type RollupPresetOptions = z.input<typeof rollupOptionsSchema>;

const manifestSchema = z.object({
  dependencies: z.record(z.string(), z.string()).optional(),
  peerDependencies: z.record(z.string(), z.string()).optional(),
  optionalDependencies: z.record(z.string(), z.string()).optional(),
});

/** Whether an import stays external: a Node built-in, or a package the manifest lists. */
const externalFor = (dir: string): ((id: string) => boolean) => {
  const manifest = parseOrThrow(
    manifestSchema,
    JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')),
    'package.json',
  );
  const packages = [
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {}),
    'tslib',
  ];
  return (id) =>
    id.startsWith('node:') ||
    builtinModules.includes(id) ||
    packages.some((name) => id === name || id.startsWith(`${name}/`));
};

/**
 * Build a package's Rollup config.
 *
 * @param options - Entry points, CLIs, plugins, output directory and tsconfig.
 * @returns The Rollup configs: the library and its types, if there are entries, then each CLI.
 * @throws Error on neither an entry nor a CLI, or an unknown option.
 *
 * @example
 * ```ts
 * export default createRollupConfig({
 *   entries: { index: 'src/index.ts' },
 *   bin: { 'my-cli': 'src/cli/my-cli/index.ts' },
 * });
 * ```
 */
export const createRollupConfig = (
  options: RollupPresetOptions,
): RollupOptions[] => {
  const {
    entries,
    bin,
    outDir,
    plugins: own,
    tsconfig,
  } = parseOrThrow(rollupOptionsSchema, options, 'createRollupConfig');
  const shared: RollupOptions = {
    external: externalFor(process.cwd()),
    onwarn: (warning, warn) => {
      const inDependencies = warning.ids?.every((id) =>
        id.includes('node_modules'),
      );
      if (warning.code !== 'CIRCULAR_DEPENDENCY' || !inDependencies)
        warn(warning);
    },
  };
  const plugins = () => [
    ...own(),
    commonjsPlugin(),
    jsonPlugin(),
    nodeResolve(),
    typescriptPlugin({
      tsconfig,
      outputToFilesystem: false,
      // The plugin compiles, and reports errors in, every file the tsconfig
      // includes that this doesn't leave out.
      exclude: ['**/*.{test,spec}.{ts,tsx}'],
      noEmit: false,
      declaration: false,
      declarationMap: false,
      incremental: false,
    }),
  ];
  const library: RollupOptions[] = [
    {
      ...shared,
      input: entries,
      plugins: plugins(),
      output: {
        dir: outDir,
        format: 'esm',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
    {
      ...shared,
      input: entries,
      plugins: [dtsPlugin({ tsconfig })],
      output: {
        dir: outDir,
        format: 'esm',
        entryFileNames: '[name].d.ts',
        chunkFileNames: 'chunks/[name]-[hash].d.ts',
      },
    },
  ];
  return [
    ...(Object.keys(entries).length > 0 ? library : []),
    ...Object.entries(bin).map(([name, input]): RollupOptions => ({
      ...shared,
      input,
      plugins: plugins(),
      output: {
        dir: `${outDir}/cli/${name}`,
        entryFileNames: 'index.js',
        format: 'esm',
        banner: '#!/usr/bin/env node',
      },
    })),
  ];
};
