/**
 * Proves a packed tarball from a scratch consumer: installs it (with its
 * workspace siblings' tarballs, its installed peers and Node's types), then
 * imports each entry point, runs each command's `--help`, and typechecks
 * each typed entry under a strict `tsc`. Writes to the scratch directory and
 * spawns npm, Node and `tsc`.
 *
 * @module
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { messageOf } from '../util/messageOf.ts';
import { npmOutput } from '../util/npm.ts';
import { installedCompanions, installedDir } from './installed.ts';
import type { PackManifest, PackTargets } from './targets.ts';

/** What proving a tarball needs. */
export interface ConsumerInput {
  /** An empty directory to build the consumer in. */
  dir: string;
  /** The package's manifest. */
  manifest: PackManifest;
  /** What it promises. */
  targets: PackTargets;
  /** Its tarball first, then those of the workspace packages it depends on. */
  tarballs: readonly string[];
  /** The package's own directory, where its peers and TypeScript are installed. */
  packageDir: string;
}

const importScript = `
const failures = [];
for (const specifier of JSON.parse(process.argv[2])) {
  try {
    await import(specifier);
  } catch (error) {
    failures.push(specifier + ': ' + (error instanceof Error ? error.message : String(error)));
  }
}
if (failures.length > 0) {
  console.error(failures.join('\\n'));
  process.exitCode = 1;
}
`;

const runNode = (args: readonly string[], cwd: string) => {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
  return {
    ok: result.status === 0,
    output: `${result.stdout}${result.stderr}`.trim(),
  };
};

const consumerTsconfig = (nodeTypes: boolean) => ({
  compilerOptions: {
    module: 'nodenext',
    moduleResolution: 'nodenext',
    target: 'es2023',
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    types: nodeTypes ? ['node'] : [],
  },
  files: ['index.ts'],
});

const checkTypes = async (
  { dir, packageDir }: ConsumerInput,
  typed: readonly string[],
): Promise<string[]> => {
  const typescript = installedDir('typescript', packageDir);
  if (typescript === undefined)
    return [
      'typescript is not installed, so the typed entry points cannot be checked',
    ];
  await writeFile(
    join(dir, 'index.ts'),
    typed
      .map((s, i) => `export type * as e${String(i)} from '${s}';\n`)
      .join(''),
  );
  await writeFile(
    join(dir, 'tsconfig.json'),
    JSON.stringify(
      consumerTsconfig(existsSync(join(dir, 'node_modules', '@types', 'node'))),
    ),
  );
  const { ok, output } = runNode(
    [join(typescript, 'bin', 'tsc'), '-p', '.'],
    dir,
  );
  return ok ? [] : [`a strict consumer's tsc fails:\n${output}`];
};

/**
 * Install a tarball into a scratch consumer and prove what it promises.
 *
 * @param input - The consumer directory, the package and its tarballs.
 * @returns One message per problem; empty when the package works as packed.
 */
export const proveConsumer = async (
  input: ConsumerInput,
): Promise<string[]> => {
  const { dir, manifest, targets, tarballs, packageDir } = input;
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: 'pack-check-consumer',
      private: true,
      type: 'module',
    }),
  );
  try {
    npmOutput(
      [
        'install',
        ...tarballs,
        ...(await installedCompanions(manifest, packageDir)),
        '--no-audit',
        '--no-fund',
        '--ignore-scripts',
        '--no-package-lock',
      ],
      dir,
    );
  } catch (error) {
    return [`the tarball does not install: ${messageOf(error)}`];
  }
  const problems: string[] = [];
  const runtime = targets.entries
    .filter((e) => e.runtime !== undefined)
    .map((e) => e.specifier);
  if (runtime.length > 0) {
    await writeFile(join(dir, 'imports.mjs'), importScript);
    const { ok, output } = runNode(
      ['imports.mjs', JSON.stringify(runtime)],
      dir,
    );
    if (!ok) problems.push(`an entry point won't import:\n${output}`);
  }
  for (const [command, file] of Object.entries(targets.bins)) {
    const { ok, output } = runNode(
      [join(dir, 'node_modules', manifest.name, file), '--help'],
      dir,
    );
    if (!ok) problems.push(`${command} --help fails:\n${output}`);
  }
  const typed = targets.entries.filter((e) => e.types).map((e) => e.specifier);
  if (typed.length > 0) problems.push(...(await checkTypes(input, typed)));
  return problems;
};
