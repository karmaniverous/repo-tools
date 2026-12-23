/**
 * Proves a packed tarball from a scratch consumer: installs it (with its
 * workspace siblings' tarballs, its required peers and Node's types at the
 * versions the repo has installed), loads the main entry and runs each
 * command's `--help` without its optional peers, then installs those and
 * loads every other entry point and typechecks each typed entry under a
 * strict `tsc`. Writes to the scratch directory and
 * spawns npm, Node and `tsc`.
 *
 * @module
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { messageOf } from '../util/messageOf.ts';
import { npmOutput, scratchInstallFlags } from '../util/npm.ts';
import { installedCompanions, installedDir } from './installed.ts';
import type { PackEntry, PackManifest, PackTargets } from './targets.ts';

/** An entry to load, the file it should reach, and how. */
type Loadable = Pick<PackEntry, 'specifier'> & PackEntry['loads'][number];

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
  /** The consumer's `.npmrc`: the repo's registries and how to sign in to them; empty for none. */
  npmrc: string;
  /** The package's own directory, where its peers and TypeScript are installed. */
  packageDir: string;
}

/** Loads each entry as a consumer would, `import()` or `require()`, and lists the ones that fail, with the file each should reach. */
const loadScript = `
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const failures = [];
for (const { specifier, file, loader } of JSON.parse(process.argv[2])) {
  try {
    if (loader === 'require') require(specifier);
    else await import(specifier);
  } catch (error) {
    failures.push(specifier + ' (' + loader + ' ' + file + '): ' + (error instanceof Error ? error.message : String(error)));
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

const consumerTsconfig = (nodeTypes: boolean, file: string) => ({
  compilerOptions: {
    module: 'nodenext',
    moduleResolution: 'nodenext',
    target: 'es2023',
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    types: nodeTypes ? ['node'] : [],
  },
  files: [file],
});

const checkTypes = async (
  { dir, packageDir }: ConsumerInput,
  typed: readonly PackEntry[],
): Promise<string[]> => {
  const typescript = installedDir('typescript', packageDir);
  if (typescript === undefined)
    return [
      'typescript is not installed, so the typed entry points cannot be checked',
    ];
  const nodeTypes = existsSync(join(dir, 'node_modules', '@types', 'node'));
  const check = async (name: string, lines: readonly string[]) => {
    if (lines.length === 0) return [];
    const project = `tsconfig.${name}.json`;
    await writeFile(join(dir, `${name}.ts`), lines.join(''));
    await writeFile(
      join(dir, project),
      JSON.stringify(consumerTsconfig(nodeTypes, `${name}.ts`)),
    );
    const { ok, output } = runNode(
      [join(typescript, 'bin', 'tsc'), '-p', project],
      dir,
    );
    return ok ? [] : [`a strict consumer's tsc fails:\n${output}`];
  };
  const [code, bare] = [true, false].map((loaded) =>
    typed.filter(({ loads }) => loads.length > 0 === loaded),
  );
  return [
    ...(await check(
      'index',
      code.map(
        ({ specifier }, i) =>
          `export type * as e${String(i)} from '${specifier}';\n`,
      ),
    )),
    // An entry with no code may only declare globals, or modules such as
    // '*.md': a consumer references it, since there is nothing to import. It
    // is checked apart, so that what it declares hides no error in the rest.
    ...(await check(
      'types',
      bare.map(({ specifier }) => `/// <reference types="${specifier}" />\n`),
    )),
  ];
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
  const { dir, manifest, npmrc, targets, tarballs, packageDir } = input;
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: 'pack-check-consumer',
      private: true,
      type: 'module',
    }),
  );
  if (npmrc !== '') await writeFile(join(dir, '.npmrc'), npmrc);
  const { required, optional } = await installedCompanions(
    manifest,
    packageDir,
  );
  const install = (specs: readonly string[]) =>
    npmOutput(['install', ...specs, ...scratchInstallFlags], dir);
  try {
    install([...tarballs, ...required]);
  } catch (error) {
    return [`the tarball does not install: ${messageOf(error)}`];
  }
  await writeFile(join(dir, 'load.mjs'), loadScript);
  const load = (entries: readonly Loadable[], when: string): string[] => {
    if (entries.length === 0) return [];
    const { ok, output } = runNode(['load.mjs', JSON.stringify(entries)], dir);
    return ok ? [] : [`an entry point won't load${when}:\n${output}`];
  };
  const runtime: Loadable[] = targets.entries.flatMap(({ specifier, loads }) =>
    loads.map((l) => ({ specifier, ...l })),
  );
  const main = runtime.filter((e) => e.specifier === manifest.name);
  const problems = load(
    main,
    optional.length > 0 ? ' without its optional peers' : '',
  );
  for (const [command, file] of Object.entries(targets.bins)) {
    const { ok, output } = runNode(
      [join(dir, 'node_modules', manifest.name, file), '--help'],
      dir,
    );
    if (!ok) problems.push(`${command} --help fails:\n${output}`);
  }
  if (optional.length > 0)
    try {
      install(optional);
    } catch (error) {
      return [
        ...problems,
        `the optional peers do not install: ${messageOf(error)}`,
      ];
    }
  problems.push(
    ...load(
      runtime.filter((e) => e.specifier !== manifest.name),
      '',
    ),
  );
  const typed = targets.entries.filter((e) => e.types);
  if (typed.length > 0) problems.push(...(await checkTypes(input, typed)));
  return problems;
};
