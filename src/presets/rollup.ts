/**
 * `createRollupConfig`: one ESM build of a package's entry points with their
 * bundled `.d.ts`, and one build per CLI with a Node shebang. Runtime
 * dependencies, peers and Node built-ins stay external; reads the
 * package's `package.json` from the current directory.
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
import type { RollupOptions } from 'rollup';
import dtsPlugin from 'rollup-plugin-dts';
import { z } from 'zod';

import { parseOrThrow } from '../util/parseOrThrow.ts';

const sourceMapSchema = z.record(z.string().min(1), z.string().min(1));

/** Options for {@link createRollupConfig}. */
export const rollupOptionsSchema = z.strictObject({
  /** Entry name to source file: `{ index: 'src/index.ts' }` builds `dist/index.js` and `dist/index.d.ts`. */
  entries: sourceMapSchema.refine(
    (entries) => Object.keys(entries).length > 0,
    'at least one entry is required',
  ),
  /** CLI name to source file: `{ foo: 'src/cli/foo/index.ts' }` builds `dist/cli/foo/index.js`. */
  bin: sourceMapSchema.default({}),
  /** The output directory. */
  outDir: z.string().default('dist'),
  /** The tsconfig the TypeScript plugin compiles with. */
  tsconfig: z.string().default('./tsconfig.json'),
});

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
 * @param options - Entry points, CLIs, output directory and tsconfig.
 * @returns The Rollup configs: the library, its types, then each CLI.
 * @throws Error on no entries or an unknown option.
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
  const { entries, bin, outDir, tsconfig } = parseOrThrow(
    rollupOptionsSchema,
    options,
    'createRollupConfig',
  );
  const external = externalFor(process.cwd());
  const plugins = () => [
    commonjsPlugin(),
    jsonPlugin(),
    nodeResolve(),
    typescriptPlugin({
      tsconfig,
      outputToFilesystem: false,
      exclude: ['**/*.test.ts', '**/*.test.tsx'],
      noEmit: false,
      declaration: false,
      declarationMap: false,
      incremental: false,
    }),
  ];
  return [
    {
      input: entries,
      external,
      plugins: plugins(),
      output: {
        dir: outDir,
        format: 'esm',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
    {
      input: entries,
      external,
      plugins: [dtsPlugin()],
      output: {
        dir: outDir,
        format: 'esm',
        entryFileNames: '[name].d.ts',
        chunkFileNames: 'chunks/[name]-[hash].d.ts',
      },
    },
    ...Object.entries(bin).map(([name, input]): RollupOptions => ({
      input,
      external,
      plugins: plugins(),
      output: {
        dir: `${outDir}/cli/${name}`,
        format: 'esm',
        banner: '#!/usr/bin/env node',
      },
    })),
  ];
};
