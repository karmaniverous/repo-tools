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
      'Cannot find npm: run repo-tools through npm (npm run verify, or npx repo-tools)',
    );
  return found;
};

/** The flags for installing into a scratch consumer: quiet, offline-first, no scripts and no lockfile. */
export const scratchInstallFlags: readonly string[] = [
  '--no-audit',
  '--no-fund',
  '--ignore-scripts',
  '--no-package-lock',
  '--prefer-offline',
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

/**
 * Run npm with its output passing straight through.
 *
 * @param args - npm's arguments.
 * @param cwd - The directory to run in.
 * @returns Whether npm exited zero.
 */
export const npmInherit = (args: readonly string[], cwd: string): boolean =>
  spawnSync(process.execPath, [npmCli(), ...args], { cwd, stdio: 'inherit' })
    .status === 0;

/**
 * Run one npm script in a directory, its output passing straight through.
 *
 * @param dir - The package directory.
 * @param script - The script's name.
 * @returns Whether it exited zero.
 */
export const npmRunScript = (dir: string, script: string): boolean =>
  npmInherit(['run', script], dir);
