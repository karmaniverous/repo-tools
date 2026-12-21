/**
 * The pack check for a repo's publishable packages: packs each, checks its
 * file list, then proves it from a scratch consumer. Reads `package.json`
 * files, writes only to a temp directory (removed after) and spawns npm,
 * Node and `tsc`.
 *
 * @module
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';

import { detectRepo } from '../detect/detectRepo.ts';
import { isPublished } from '../detect/kinds.ts';
import { parseOrThrow } from '../util/parseOrThrow.ts';
import { proveConsumer } from './consumer.ts';
import {
  checkTarballFiles,
  defaultForbidden,
  packPackage,
  shipsDist,
  type Tarball,
} from './tarball.ts';
import {
  type PackManifest,
  packManifestSchema,
  packTargets,
} from './targets.ts';

/** The root `package.json`'s pack settings: `ci.pack.forbidden`, globs no tarball may hold. */
const packConfigSchema = z.looseObject({
  ci: z
    .looseObject({
      pack: z
        .strictObject({ forbidden: z.array(z.string()).default([]) })
        .optional(),
    })
    .optional(),
});

const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(path, 'utf8'));

/**
 * The globs no tarball in the repo may hold: `*.local` files, then the
 * repo's `ci.pack.forbidden`.
 *
 * @param root - The repo root.
 * @returns The patterns.
 * @throws Error naming the file when `ci.pack` is invalid.
 */
export const forbiddenPatterns = async (root: string): Promise<string[]> => {
  const path = join(root, 'package.json');
  const { ci } = parseOrThrow(packConfigSchema, await readJson(path), path);
  return [...defaultForbidden, ...(ci?.pack?.forbidden ?? [])];
};

/** The pack check's verdict on one package. */
export interface PackResult {
  /** The package directory, relative to the repo root. */
  dir: string;
  /** The package name. */
  name: string;
  /** What is wrong; empty when it passed. */
  problems: string[];
}

interface Packed {
  dir: string;
  manifest: PackManifest;
  tarball: Tarball;
}

const dependencyNames = ({
  dependencies = {},
  optionalDependencies = {},
  peerDependencies = {},
}: PackManifest) => [
  ...Object.keys(dependencies),
  ...Object.keys(optionalDependencies),
  ...Object.keys(peerDependencies),
];

/** The tarballs of the packed workspace packages `start` depends on, transitively. */
const siblingTarballs = (start: Packed, all: readonly Packed[]): string[] => {
  const byName = new Map(all.map((p) => [p.manifest.name, p]));
  const seen = new Set<Packed>([start]);
  const queue = [start];
  for (let next = queue.shift(); next; next = queue.shift())
    for (const dep of dependencyNames(next.manifest)) {
      const sibling = byName.get(dep);
      if (sibling !== undefined && !seen.has(sibling)) {
        seen.add(sibling);
        queue.push(sibling);
      }
    }
  seen.delete(start);
  return [...seen].map((p) => p.tarball.path);
};

/** Options for {@link packCheck}. */
export interface PackCheckOptions {
  /** The repo root. */
  root: string;
  /** The publishable packages' directories, relative to the root. */
  dirs: readonly string[];
  /** Where each verdict is reported as it comes. */
  log?: ((line: string) => void) | undefined;
}

const report = ({ name, problems }: PackResult) =>
  problems.length === 0
    ? `pack check: ${name}: ok`
    : [
        `pack check: ${name}: failed`,
        ...problems.map((p) => `  ${p.replace(/\n/g, '\n    ')}`),
      ].join('\n');

/**
 * Run the pack check over the given packages.
 *
 * @param options - The repo root, the package directories and a logger.
 * @returns A verdict per package, in the order given.
 * @throws Error when a manifest is invalid or `npm pack` fails.
 */
export const packCheck = async ({
  root,
  dirs,
  log,
}: PackCheckOptions): Promise<PackResult[]> => {
  const forbidden = await forbiddenPatterns(root);
  const scratch = await mkdtemp(join(tmpdir(), 'repo-tools-pack-'));
  try {
    const packed: Packed[] = [];
    for (const dir of dirs) {
      const path = join(root, dir, 'package.json');
      const manifest = parseOrThrow(
        packManifestSchema,
        await readJson(path),
        path,
      );
      packed.push({
        dir,
        manifest,
        tarball: packPackage(join(root, dir), scratch),
      });
    }
    const results: PackResult[] = [];
    for (const [i, p] of packed.entries()) {
      const targets = packTargets(p.manifest);
      const listed = checkTarballFiles(
        p.tarball.files,
        targets.files,
        forbidden,
        shipsDist(p.manifest.files),
      );
      const problems =
        listed.length > 0
          ? listed
          : await proveConsumer({
              dir: join(scratch, `consumer-${String(i)}`),
              manifest: p.manifest,
              targets,
              tarballs: [p.tarball.path, ...siblingTarballs(p, packed)],
              packageDir: join(root, p.dir),
            });
      const result = { dir: p.dir, name: p.manifest.name, problems };
      log?.(report(result));
      results.push(result);
    }
    return results;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
};

/**
 * Run the pack check over every publishable package in a repo: each with
 * the `library` kind that is not a template package.
 *
 * @param root - The repo root; defaults to the current directory.
 * @param log - Where each verdict is reported as it comes.
 * @returns A verdict per package; empty when nothing is published.
 * @throws Error when detection fails, a manifest is invalid or `npm pack` fails.
 */
export const packCheckRepo = async (
  root = '.',
  log?: (line: string) => void,
): Promise<PackResult[]> => {
  const detection = await detectRepo(root);
  return packCheck({
    root: detection.root,
    dirs: detection.packages.filter(isPublished).map((p) => p.dir),
    log,
  });
};
