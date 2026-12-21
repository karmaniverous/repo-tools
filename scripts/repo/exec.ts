/**
 * Process helpers for `verify:repo`: run Node, npm and installed bins with
 * no shell, so every OS runs them the same; log steps and fail loudly.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';

import { npmOutput } from '../../src/util/npm.ts';

/**
 * Stop `verify:repo`.
 *
 * @param message - What went wrong.
 * @returns Never.
 * @throws Error always.
 */
export const fail = (message: string): never => {
  throw new Error(`verify:repo: ${message}`);
};

/**
 * Log a step that passed.
 *
 * @param message - What passed.
 */
export const step = (message: string) => {
  console.log(`verify:repo: ${message}`);
};

/** Run a program with no shell, returning its stdout. */
const run = (file: string, args: string[], cwd: string): string =>
  execFileSync(file, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

/** Run npm, returning its stdout. */
export const npm = npmOutput;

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
