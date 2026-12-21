/**
 * Builds the `repo-tools` command-line program: `sync [--check]`, with any
 * extensions an extender passes layered after `repo-tools`' own templates.
 *
 * @module
 */
import { Command } from '@commander-js/extra-typings';

import { version } from '../../../package.json';
import type { ExtensionInput } from '../../sync/extension.ts';
import { formatSync } from '../../sync/formatSync.ts';
import { syncRepo } from '../../sync/syncRepo.ts';

/** Options for {@link createProgram}. */
export interface ProgramOptions {
  /** Extensions layered after `repo-tools`' own templates, in order. */
  extensions?: readonly ExtensionInput[];
}

/**
 * Create the `repo-tools` program. Run with no command, it prints its help.
 * An extender's CLI is this program created with its extensions.
 *
 * @param options - The extensions to layer.
 * @returns The program, ready to parse.
 */
export const createProgram = ({ extensions = [] }: ProgramOptions = {}) => {
  const program = new Command()
    .name('repo-tools')
    .description(
      'Shared tooling for karmaniverous repos: presets, synced files, sync --check and verify.',
    )
    .version(version);
  program.action(() => {
    program.outputHelp();
  });
  program
    .command('sync')
    .description(
      'Write the synced files into the repo in the current directory; with --check, write nothing and fail when one differs.',
    )
    .option('--check', 'report differences instead of writing')
    .action(async ({ check = false }) => {
      try {
        const report = await syncRepo({ check, extensions });
        process.stdout.write(`${formatSync(report, check)}\n`);
        if (!report.ok) process.exitCode = 1;
      } catch (error) {
        program.error(error instanceof Error ? error.message : String(error));
      }
    });
  return program;
};
