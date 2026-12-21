/**
 * `verify:repo`, repo-tools' own extra gates after the shared pack check:
 * packs this package and proves what only repo-tools promises: every
 * template is in the tarball, the installed bin reports this version and
 * syncs a fresh repo to a clean `sync --check`, the runtime entry detects a
 * repo, and the presets run in a synced repo. Needs `npm run build` first;
 * writes only to a temp directory, which it removes.
 *
 * @module
 */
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
import { join, relative, resolve, sep } from 'node:path';

import { z } from 'zod';

import { packPackage } from '../src/pack/tarball.ts';
import { scratchInstallFlags } from '../src/util/npm.ts';
import { exec, fail, indent, node, npm, step } from './repo/exec.ts';
import { provePresets } from './repo/presets.ts';

const repoRoot = resolve(import.meta.dirname, '..');

const versionSchema = z.object({ version: z.string() });

const detectionScript = `
import { detectRepo, detectionSchema, formatDetection } from '@karmaniverous/repo-tools';

const detection = detectionSchema.parse(await detectRepo(process.argv[2]));
console.log(formatDetection(detection));
const [pkg] = detection.packages;
if (detection.shape !== 'root' || !pkg?.kinds.includes('library') || !pkg.bin)
  throw new Error('unexpected detection of repo-tools itself');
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

const main = async () => {
  if (!existsSync(join(repoRoot, 'dist')))
    fail('no dist; run npm run build first');
  const { version } = versionSchema.parse(
    JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8')),
  );
  const scratch = await mkdtemp(join(tmpdir(), 'repo-tools-verify-repo-'));
  try {
    const tarball = packPackage(repoRoot, scratch);
    const templates = await templateFiles();
    const unpacked = templates.filter((f) => !tarball.files.includes(f));
    if (unpacked.length > 0) fail(`tarball lacks ${unpacked.join(', ')}`);
    step(`tarball holds all ${String(templates.length)} templates`);

    const consumer = join(scratch, 'consumer');
    await mkdir(consumer);
    await writeFile(
      join(consumer, 'package.json'),
      JSON.stringify({ name: 'consumer', private: true, type: 'module' }),
    );
    npm(['install', tarball.path, ...scratchInstallFlags], consumer);
    step('installed the tarball');

    const reported = exec('repo-tools', ['--version'], consumer).trim();
    if (reported !== version)
      fail(`bin reports ${reported}, package is ${version}`);
    step(`bin reports version ${reported}`);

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
    console.log(indent(node([bin, 'sync', '--check'], fresh)));
    step('installed bin syncs a fresh repo and its --check is clean');

    await writeFile(join(consumer, 'detect.mjs'), detectionScript);
    console.log(indent(node(['detect.mjs', repoRoot], consumer)));
    step('runtime entry detects this repo');

    await provePresets(join(scratch, 'presets'), {
      repoRoot,
      tarball: tarball.path,
    });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
};

await main();
