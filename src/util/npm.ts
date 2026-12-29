/**
 * Runs npm with no shell, so every OS runs it the same: through the
 * `npm-cli.js` that launched this process, or the one installed beside Node.
 * Spawns processes.
 *
 * @module
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { z } from 'zod';

const npmCliName = 'npm-cli.js';

/**
 * Where npm's CLI script may be: what npm set in `npm_execpath`, then beside
 * Node (Windows installs), then under Node's prefix (Unix installs).
 *
 * @param execPath - Node's executable.
 * @param execpathEnv - The `npm_execpath` variable.
 * @returns The candidates, most trusted first.
 */
export const npmCliCandidates = (
  execPath: string,
  execpathEnv: string | undefined,
): string[] => {
  const nodeDir = dirname(execPath);
  return [
    ...(execpathEnv !== undefined && basename(execpathEnv) === npmCliName
      ? [execpathEnv]
      : []),
    join(nodeDir, 'node_modules', 'npm', 'bin', npmCliName),
    join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', npmCliName),
  ];
};

/**
 * The npm CLI script this process should run.
 *
 * @returns Its path.
 * @throws Error when npm cannot be found.
 */
export const npmCli = (): string => {
  const found = npmCliCandidates(
    process.execPath,
    process.env.npm_execpath,
  ).find((c) => existsSync(c));
  if (found === undefined)
    throw new Error(
      'Cannot find npm: run repo-tools through npm (npx --no repo-tools)',
    );
  return found;
};

/**
 * The flags for installing into a scratch consumer: quiet, no scripts and no
 * lockfile. Not `--prefer-offline`: npm then trusts a version list in its
 * cache however old it is, and fails on a version that is newer.
 */
export const scratchInstallFlags: readonly string[] = [
  '--no-audit',
  '--no-fund',
  '--ignore-scripts',
  '--no-package-lock',
];

/**
 * Run npm and return its stdout; its stderr passes through.
 *
 * @param args - npm's arguments.
 * @param cwd - The directory to run in.
 * @returns npm's stdout.
 * @throws Error when npm exits non-zero.
 */
export const npmOutput = (args: readonly string[], cwd: string): string =>
  execFileSync(process.execPath, [npmCli(), ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

/** What `npm view --json` prints when it fails. */
const npmErrorSchema = z.object({
  error: z.object({ code: z.string(), summary: z.string() }),
});

const npmErrorOf = (stdout: string) => {
  try {
    return npmErrorSchema.parse(JSON.parse(stdout)).error;
  } catch {
    return undefined;
  }
};

/** A package version to look for. */
export interface PublishedVersion {
  /** The package's name. */
  name: string;
  /** The version. */
  version: string;
  /** Its `publishConfig`, which may name the registry it is published to. */
  publishConfig?: Readonly<Record<string, unknown>>;
}

/**
 * Whether the registry a package is published to has a version of it. Finds
 * the registry as `npm publish` does: the package's scope in `publishConfig`,
 * the scope in the npm config, then `registry` in either. Asks it anew rather
 * than npm's cache, as `npm view` does.
 *
 * @param published - The version, and the package's `publishConfig`.
 * @param cwd - The directory whose npm config signs in.
 * @returns `false` when the registry says it has no such version, or none that this sign-in may see.
 * @throws Error when it gives no answer: it can't be reached, or refuses the sign-in.
 */
export const npmHasVersion = (
  { name, version, publishConfig = {} }: PublishedVersion,
  cwd: string,
): boolean => {
  const flags = ['registry', `${name.split('/')[0]}:registry`].flatMap(
    (key) => {
      const registry = publishConfig[key];
      return typeof registry === 'string' ? [`--${key}=${registry}`] : [];
    },
  );
  const {
    error: unspawned,
    status,
    stdout,
    stderr,
  } = spawnSync(
    process.execPath,
    [npmCli(), 'view', `${name}@${version}`, 'version', '--json', ...flags],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  if (unspawned !== undefined) throw unspawned;
  if (status === 0) return true;
  const error = npmErrorOf(stdout);
  if (error?.code === 'E404') return false;
  throw new Error(
    `Cannot ask the registry for ${name} ${version}: ${error?.summary ?? stderr.trim()}`,
  );
};
