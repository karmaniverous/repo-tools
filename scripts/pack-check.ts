/**
 * Pack check: packs this package, installs the tarball into a scratch
 * consumer, and proves its contents (every template included), its
 * `repo-tools` bin (`sync` then a clean `sync --check` in a fresh repo), its
 * runtime entry and its types under a strict consumer `tsc`. Needs `npm run build` first;
 * writes only to a temp directory, which it removes.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve, sep } from 'node:path';

import { z } from 'zod';

const repoRoot = resolve(import.meta.dirname, '..');

const fail = (message: string): never => {
  throw new Error(`pack check: ${message}`);
};

const step = (message: string) => {
  console.log(`pack check: ${message}`);
};

/** Run a program with no shell, returning its stdout. */
const run = (file: string, args: string[], cwd: string): string =>
  execFileSync(file, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

/** npm's own CLI, so npm runs without a shell on every OS; `npm run` sets it. */
const npmCli = process.env.npm_execpath ?? '';
if (basename(npmCli) !== 'npm-cli.js')
  fail('run this script through npm run pack:check');

/** Run npm with `args`, returning its stdout. */
const npm = (args: string[], cwd: string): string =>
  run(process.execPath, [npmCli, ...args], cwd);

/** Run Node with `args`, returning its stdout. */
const node = (args: string[], cwd: string): string =>
  run(process.execPath, args, cwd);

const packOutputSchema = z.tuple([
  z.object({
    filename: z.string(),
    files: z.array(z.object({ path: z.string() })),
  }),
]);

const versionSchema = z.object({ version: z.string() });

const requiredFiles = [
  'package.json',
  'LICENSE',
  'README.md',
  'dist/index.js',
  'dist/index.d.ts',
  'dist/cli/repo-tools/index.js',
];

const consumerScript = `
import { detectRepo, detectionSchema, formatDetection } from '@karmaniverous/repo-tools';

const detection = detectionSchema.parse(await detectRepo(process.argv[2]));
console.log(formatDetection(detection));
const [pkg] = detection.packages;
if (detection.shape !== 'root' || !pkg?.kinds.includes('library') || !pkg.bin)
  throw new Error('unexpected detection of repo-tools itself');
`;

const consumerTypes = `
import {
  defineExtension,
  type Detection,
  detectRepo,
  formatDetection,
  type Kind,
  type SyncReport,
  syncRepo,
} from '@karmaniverous/repo-tools';

const detection: Detection = await detectRepo('.');
const kinds: Kind[] = detection.packages.flatMap((p) => p.kinds);
export const text: string = formatDetection(detection) + kinds.join();
const extension = defineExtension({ name: 'x', templates: '/x' });
const report: SyncReport = await syncRepo({ check: true, extensions: [extension] });
export const ok: boolean = report.ok;
`;

/** Every file under \`templates/\`, as the tarball names it. */
const templateFiles = async (): Promise<string[]> => {
  const dir = join(repoRoot, 'templates');
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) =>
      relative(repoRoot, join(e.parentPath, e.name)).split(sep).join('/'),
    );
};

const consumerTsconfig = {
  compilerOptions: {
    module: 'nodenext',
    moduleResolution: 'nodenext',
    target: 'es2023',
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    types: [],
  },
  files: ['index.ts'],
};

const main = async () => {
  if (!existsSync(join(repoRoot, 'dist')))
    fail('no dist; run npm run build first');
  const { version } = versionSchema.parse(
    JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8')),
  );
  const scratch = await mkdtemp(join(tmpdir(), 'repo-tools-pack-'));
  try {
    const [packed] = packOutputSchema.parse(
      JSON.parse(
        npm(['pack', '--json', '--pack-destination', scratch], repoRoot),
      ),
    );
    const files = packed.files.map((f) => f.path);
    step(`packed ${String(files.length)} files`);
    for (const required of requiredFiles)
      if (!files.includes(required)) fail(`tarball lacks ${required}`);
    const forbidden = files.filter(
      (f) => f.endsWith('.local') || f.includes('.test.'),
    );
    if (forbidden.length > 0) fail(`tarball holds ${forbidden.join(', ')}`);
    const templates = await templateFiles();
    const unpacked = templates.filter((f) => !files.includes(f));
    if (unpacked.length > 0) fail(`tarball lacks ${unpacked.join(', ')}`);
    step(`tarball holds all ${String(templates.length)} templates`);

    const consumer = join(scratch, 'consumer');
    await mkdir(consumer);
    await writeFile(
      join(consumer, 'package.json'),
      JSON.stringify({ name: 'consumer', private: true, type: 'module' }),
    );
    npm(
      [
        'install',
        join(scratch, packed.filename),
        '--no-audit',
        '--no-fund',
        '--ignore-scripts',
      ],
      consumer,
    );
    step('installed the tarball');

    const reported = npm(
      ['exec', '--no', '--', 'repo-tools', '--version'],
      consumer,
    ).trim();
    if (reported !== version)
      fail(`bin reports ${reported}, package is ${version}`);
    npm(['exec', '--no', '--', 'repo-tools', '--help'], consumer);
    step(`bin runs (version ${reported})`);

    const fresh = join(scratch, 'fresh');
    await mkdir(fresh);
    await writeFile(
      join(fresh, 'package.json'),
      JSON.stringify({ name: 'fresh', version: '0.0.0' }),
    );
    const bin = join(
      consumer,
      'node_modules',
      '@karmaniverous',
      'repo-tools',
      'dist',
      'cli',
      'repo-tools',
      'index.js',
    );
    node([bin, 'sync'], fresh);
    console.log(
      node([bin, 'sync', '--check'], fresh).trimEnd().replace(/^/gm, '  '),
    );
    step('installed bin syncs a fresh repo and its --check is clean');

    await writeFile(join(consumer, 'check.mjs'), consumerScript);
    console.log(
      node(['check.mjs', repoRoot], consumer).trimEnd().replace(/^/gm, '  '),
    );
    step('runtime entry imports and detects');

    await writeFile(join(consumer, 'index.ts'), consumerTypes);
    await writeFile(
      join(consumer, 'tsconfig.json'),
      JSON.stringify(consumerTsconfig),
    );
    node(
      [join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', '.'],
      consumer,
    );
    step('strict consumer typecheck passes');
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
};

await main();
