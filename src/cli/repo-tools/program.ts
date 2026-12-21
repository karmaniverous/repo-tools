/**
 * Builds the `repo-tools` command-line program (name, description, version);
 * commands are added as they are built.
 *
 * @module
 */
import { Command } from '@commander-js/extra-typings';

import { version } from '../../../package.json';

/**
 * Create the `repo-tools` program. Run with no command, it prints its help.
 *
 * @returns The program, ready to parse.
 */
export const createProgram = () => {
  const program = new Command()
    .name('repo-tools')
    .description(
      'Shared tooling for karmaniverous repos: presets, synced files, sync --check and verify.',
    )
    .version(version);
  program.action(() => {
    program.outputHelp();
  });
  return program;
};
