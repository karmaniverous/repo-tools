/**
 * Rollup config: the ESM library, its bundled `.d.ts`, and one bundle per CLI
 * under `src/cli/<name>`, with runtime dependencies left external.
 *
 * @module
 */
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

import commonjsPlugin from '@rollup/plugin-commonjs';
import jsonPlugin from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import typescriptPlugin from '@rollup/plugin-typescript';
import type { InputOptions, RollupOptions } from 'rollup';
import dtsPlugin from 'rollup-plugin-dts';

const require = createRequire(import.meta.url);
const pkg = require('./package.json') as {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

const outputPath = 'dist';

const typescript = typescriptPlugin({
  tsconfig: './tsconfig.json',
  outputToFilesystem: false,
  include: ['src/**/*.ts'],
  exclude: ['**/*.test.ts'],
  noEmit: false,
  declaration: false,
  declarationMap: false,
  incremental: false,
});

const external = [
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
  'tslib',
];

const commonInputOptions: InputOptions = {
  external: (id) =>
    id.startsWith('node:') ||
    external.some((dep) => id === dep || id.startsWith(`${dep}/`)),
  plugins: [commonjsPlugin(), jsonPlugin(), nodeResolve(), typescript],
};

const cliCommands = readdirSync('src/cli');

const config: RollupOptions[] = [
  {
    ...commonInputOptions,
    input: 'src/index.ts',
    output: [{ dir: outputPath, format: 'esm' }],
  },
  {
    input: 'src/index.ts',
    output: [{ file: `${outputPath}/index.d.ts`, format: 'esm' }],
    plugins: [dtsPlugin()],
  },
  ...cliCommands.map<RollupOptions>((c) => ({
    ...commonInputOptions,
    input: `src/cli/${c}/index.ts`,
    output: [
      {
        dir: `${outputPath}/cli/${c}`,
        format: 'esm',
        banner: '#!/usr/bin/env node',
      },
    ],
  })),
];

export default config;
