/**
 * Process helpers for the pack check: run Node, npm and installed bins with
 * no shell, so every OS runs them the same; log steps and fail loudly.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

/**
 * Stop the pack check.
 *
 * @param message - What went wrong.
 * @returns Never.
 * @throws Error always.
 */
export const fail = (message: string): never => {
  throw new Error(`pack check: ${message}`);
};

/**
 * Log a step that passed.
 *
 * @param message - What passed.
 */
export const step = (message: string) => {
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
const npmCli = (): string => {
  const cli = process.env.npm_execpath ?? '';
  return basename(cli) === 'npm-cli.js'
    ? cli
    : fail('run this script through npm run pack:check');
};

/**
 * Run npm.
 *
 * @param args - npm's arguments.
 * @param cwd - The directory to run in.
 * @returns npm's stdout.
 */
export const npm = (args: string[], cwd: string): string =>
  run(process.execPath, [npmCli(), ...args], cwd);

/**
 * Run Node.
 *
 * @param args - Node's arguments.
 * @param cwd - The directory to run in.
 * @returns Node's stdout.
 */
export const node = (args: string[], cwd: string): string =>
  run(process.execPath, args, cwd);

/**
 * Run git.
 *
 * @param args - git's arguments.
 * @param cwd - The directory to run in.
 * @returns git's stdout.
 */
export const git = (args: string[], cwd: string): string =>
  run('git', args, cwd);

/**
 * Run a bin installed in `cwd`, through `npm exec`.
 *
 * @param bin - The bin's name.
 * @param args - Its arguments.
 * @param cwd - The directory it is installed in.
 * @returns Its stdout.
 */
export const exec = (bin: string, args: string[], cwd: string): string =>
  npm(['exec', '--no', '--', bin, ...args], cwd);

/**
 * Indent a tool's output under the step that ran it.
 *
 * @param text - The output.
 * @returns It, indented two spaces.
 */
export const indent = (text: string): string =>
  text.trimEnd().replace(/^/gm, '  ');
