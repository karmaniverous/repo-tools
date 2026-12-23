/**
 * `repo-tools sync [--check]`: detects the repo, reads every layer's
 * templates, and for each destination the repo gets either writes it or,
 * with `check`, reports how it differs; reads and writes the file system.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { createTwoFilesPatch } from 'diff';

import { detectRepo } from '../detect/detectRepo.ts';
import { readManifest } from '../detect/manifest.ts';
import type { DetectedPackage, Detection } from '../detect/schema.ts';
import { githubRepoOf } from '../util/githubRepo.ts';
import { callsItself } from './caller.ts';
import { type Destination, selectFor } from './catalog.ts';
import { toLf } from './discover.ts';
import { type Extension, type ExtensionInput, layersOf } from './extension.ts';
import { loadCatalog } from './loadCatalog.ts';
import type { Ownership } from './ownership.ts';
import { planDestination } from './plan.ts';
import { releaseConfigProblems } from './releaseConfig.ts';

/**
 * What happened to one destination. `created` and `updated` are written;
 * `missing` and `differs` are `--check` failures; `skipped` is never
 * written (`note` says why).
 */
export type SyncStatus =
  'unchanged' | 'created' | 'updated' | 'missing' | 'differs' | 'skipped';

/** One destination's result. */
export interface SyncResult {
  /** The destination, relative to the repo root. */
  dest: string;
  /** How it is owned. */
  ownership: Ownership;
  /** What happened. */
  status: SyncStatus;
  /** Why it was skipped. */
  note?: string;
  /** A unified diff of the owned part, as it was against as it should be: with `--check`, and for the `package.json` scripts a sync writes. */
  diff?: string;
}

/** The outcome of a sync run. */
export interface SyncReport {
  /** The repo's detection. */
  detection: Detection;
  /** One result per destination the repo gets: the root's, then each package's. */
  results: SyncResult[];
  /** What a release needs that no template can write; reported with and without `--check`. */
  problems: string[];
  /** `false` when `--check` found a destination missing or different, or any problem. */
  ok: boolean;
}

const templatePackageOf = (
  packages: readonly DetectedPackage[],
  dest: string,
): DetectedPackage | undefined =>
  packages.find(
    (p) => p.template && (p.dir === '.' || dest.startsWith(`${p.dir}/`)),
  );

const syncOne = async (
  root: string,
  destination: Destination,
  check: boolean,
): Promise<SyncResult> => {
  const { dest, ownership } = destination;
  const path = join(root, dest);
  const existing = existsSync(path)
    ? toLf(await readFile(path, 'utf8'))
    : undefined;
  const plan = await planDestination(destination, existing, path);
  if (plan === undefined)
    return { dest, ownership, status: 'skipped', note: 'no file to manage' };
  if (plan.current === plan.expected)
    return { dest, ownership, status: 'unchanged' };
  const diff = () =>
    createTwoFilesPatch(
      dest,
      dest,
      plan.current ?? '',
      plan.expected,
      'current',
      'expected',
    );
  if (check)
    return {
      dest,
      ownership,
      status: existing === undefined ? 'missing' : 'differs',
      diff: diff(),
    };
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, plan.next);
  return {
    dest,
    ownership,
    status: existing === undefined ? 'created' : 'updated',
    // A replaced script may have run something nothing runs any more.
    ...(ownership === 'managed-keys' ? { diff: diff() } : {}),
  };
};

/**
 * Sync a repo with the given layers.
 *
 * @param root - The repo root.
 * @param check - Write nothing; report each difference instead.
 * @param layers - The layers, `repo-tools`' own first.
 * @returns The report.
 * @throws Error when detection fails or a template breaks a layering rule.
 */
export const syncWithLayers = async (
  root: string,
  check: boolean,
  layers: readonly Extension[],
): Promise<SyncReport> => {
  const detection = await detectRepo(root);
  const catalog = await loadCatalog(layers);
  const { repository } = await readManifest(detection.root);
  const githubRepo = githubRepoOf(
    repository,
    join(detection.root, 'package.json'),
  );
  const skipNote = (destination: Destination): string | undefined => {
    const owner = templatePackageOf(detection.packages, destination.dest);
    if (owner !== undefined) return `inside template package ${owner.dir}`;
    return callsItself(destination, githubRepo)
      ? 'the workflow it calls is this file'
      : undefined;
  };
  const results: SyncResult[] = [];
  for (const destination of selectFor(catalog, detection)) {
    const note = skipNote(destination);
    results.push(
      note === undefined
        ? await syncOne(detection.root, destination, check)
        : {
            dest: destination.dest,
            ownership: destination.ownership,
            status: 'skipped',
            note,
          },
    );
  }
  const problems = await releaseConfigProblems(
    detection,
    layers.some((l) => l.replacesScripts.includes('changelog')),
  );
  return {
    detection,
    results,
    problems,
    ok:
      results.every((r) => r.status !== 'missing' && r.status !== 'differs') &&
      (!check || problems.length === 0),
  };
};

/** Options for {@link syncRepo}. */
export interface SyncOptions {
  /** The repo root; defaults to the current directory. */
  root?: string;
  /** Write nothing; report each difference instead. */
  check?: boolean;
  /** Extensions layered after `repo-tools`' own templates, in order. */
  extensions?: readonly ExtensionInput[];
}

/**
 * Sync a repo: `repo-tools sync`, or `repo-tools sync --check` with `check`.
 *
 * @param options - Root, check mode and extensions.
 * @returns The report.
 * @throws Error when detection fails or a template breaks a layering rule.
 */
export const syncRepo = ({
  root = '.',
  check = false,
  extensions = [],
}: SyncOptions = {}): Promise<SyncReport> =>
  syncWithLayers(root, check, layersOf(extensions));
