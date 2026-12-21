/**
 * Proves the packed presets where they run: syncs a small library repo with
 * the tarball's `repo-tools`, installs the peer tools at the versions this
 * repo tests with, and runs every tool on it through the seeded configs.
 * Writes only under the directory it is given.
 *
 * @module
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { exec, fail, git, indent, node, npm, step } from './exec.ts';

/** Where the tarball and this repo are. */
export interface PresetsSource {
  /** This repo's root, whose installed tools set the versions to test with. */
  repoRoot: string;
  /** The packed tarball. */
  tarball: string;
}

const manifestSchema = z.object({
  peerDependencies: z.record(z.string(), z.string()),
});
const versionSchema = z.object({ version: z.string() });

/** The library the presets are proved on: one documented export and its test. */
const files: Record<string, string> = {
  'src/index.ts': `/**
 * A small library for the pack check.
 *
 * @packageDocumentation
 */

/**
 * Add two numbers.
 *
 * @param a - The first.
 * @param b - The second.
 * @returns Their sum.
 */
export const add = (a: number, b: number): number => a + b;
`,
  'src/index.test.ts': `import { expect, it } from 'vitest';

import { add } from './index';

it('adds', () => {
  expect(add(1, 2)).toBe(3);
});
`,
  'README.md': '# library\n',
};

/** release-it reads `.release-it.ts` through c12: load it the same way. */
const loadReleaseConfig = `import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.resolve('release-it/package.json'));
const { loadConfig } = await import(pathToFileURL(require.resolve('c12')).href);
const { config } = await loadConfig({
  name: 'release-it',
  configFile: '.release-it',
  packageJson: true,
  rcFile: false,
  envName: false,
});
console.log(JSON.stringify(config));
`;

const releaseConfigSchema = z.object({
  git: z.object({ tagName: z.literal('${version}') }),
  npm: z.object({ publish: z.literal(true) }),
});

/** `name@version` for each peer and `@types/node`, as this repo installed them. */
const toolSpecs = async (repoRoot: string): Promise<string[]> => {
  const { peerDependencies } = manifestSchema.parse(
    JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8')),
  );
  return Promise.all(
    [...Object.keys(peerDependencies), '@types/node'].map(async (name) => {
      const { version } = versionSchema.parse(
        JSON.parse(
          await readFile(
            join(repoRoot, 'node_modules', name, 'package.json'),
            'utf8',
          ),
        ),
      );
      return `${name}@${version}`;
    }),
  );
};

/** Each tool, as the canonical scripts and seeded configs run it. */
const tools: [label: string, bin: string, args: string[]][] = [
  ['tsconfig base', 'tsc', []],
  ['ESLint level', 'eslint', ['--max-warnings', '0', '.']],
  ['Prettier config', 'prettier', ['--check', '.']],
  ['Vitest preset', 'vitest', ['run']],
  ['TypeDoc base', 'typedoc', []],
  ['knip preset', 'knip', []],
  ['lefthook config', 'lefthook', ['validate']],
  [
    'Rollup preset',
    'rollup',
    [
      '--config',
      'rollup.config.ts',
      '--configPlugin',
      'typescript={incremental:false,outputToFilesystem:false}',
    ],
  ],
];

/**
 * Sync a library repo in `dir` from the tarball and run every tool on it.
 *
 * @param dir - An empty directory to build the repo in; it must not exist.
 * @param source - The tarball and this repo's root.
 * @throws Error when any tool fails.
 */
export const provePresets = async (
  dir: string,
  { repoRoot, tarball }: PresetsSource,
): Promise<void> => {
  await mkdir(join(dir, 'src'), { recursive: true });
  git(['init', '--quiet'], dir);
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: 'library',
      version: '0.0.0',
      type: 'module',
      repository: 'github:acme/library',
      prettier: '@karmaniverous/repo-tools/prettier',
    }),
  );
  for (const [path, text] of Object.entries(files))
    await writeFile(join(dir, path), text);
  npm(
    [
      'install',
      '--save-dev',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      tarball,
      ...(await toolSpecs(repoRoot)),
    ],
    dir,
  );
  exec('repo-tools', ['sync'], dir);
  step('synced a library repo with the tarball and its peer tools');
  for (const [label, bin, args] of tools) {
    const out = exec(bin, args, dir);
    if (process.env.PACK_CHECK_VERBOSE) console.log(indent(out));
    step(`${label} passes on it`);
  }
  const release = releaseConfigSchema.safeParse(
    JSON.parse(node(['--input-type=module', '--eval', loadReleaseConfig], dir)),
  );
  if (!release.success) fail(`release-it config: ${release.error.message}`);
  step('release-it loads the seeded config: tags x.y.z, publishes');
};
