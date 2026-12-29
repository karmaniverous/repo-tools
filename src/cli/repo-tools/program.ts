/**
 * Builds the `repo-tools` command-line program: `sync [--check]`,
 * `check-generated`, `pack-check`, and the release commands `changelog`, `check-siblings` and
 * `plugin-version`, with any extensions an extender passes layered after
 * `repo-tools`' own templates.
 *
 * @module
 */
import { Command, Option } from '@commander-js/extra-typings';

import { version as ownVersion } from '../../../package.json';
import { checkGenerated } from '../../generated/checkGenerated.ts';
import { packCheckRepo } from '../../pack/packCheck.ts';
import { writeChangelog } from '../../release/changelog.ts';
import {
  commitFix,
  fixSiblings,
  formatFix,
} from '../../release/fixSiblings.ts';
import { writePluginVersion } from '../../release/pluginVersion.ts';
import { checkSiblings } from '../../release/siblings.ts';
import type { ExtensionInput } from '../../sync/extension.ts';
import { formatSync } from '../../sync/formatSync.ts';
import { syncRepo } from '../../sync/syncRepo.ts';
import { messageOf } from '../../util/messageOf.ts';

/** Options for {@link createProgram}. */
export interface ProgramOptions {
  /** Extensions layered after `repo-tools`' own templates, in order. */
  extensions?: readonly ExtensionInput[];
  /** The command's name, in its help and messages; `repo-tools` by default. */
  name?: string;
  /** What `--version` prints; `repo-tools`' own version by default. */
  version?: string;
}

/**
 * Create the `repo-tools` program. Run with no command, it prints its help.
 * An extender's CLI is this program created with its extensions, name and version.
 *
 * @param options - The extensions to layer, and the command's name and version.
 * @returns The program, ready to parse.
 */
export const createProgram = ({
  extensions = [],
  name = 'repo-tools',
  version = ownVersion,
}: ProgramOptions = {}) => {
  const program = new Command()
    .name(name)
    .description(
      'Shared tooling for karmaniverous repos: presets, synced files and scripts, the pack check and the release process.',
    )
    .version(version);
  /** Run a command, failing the process when it reports failure and reporting a thrown error as a command error. */
  const guarded = async (run: () => Promise<boolean>) => {
    try {
      if (!(await run())) process.exitCode = 1;
    } catch (error) {
      program.error(messageOf(error));
    }
  };
  program.action(() => {
    program.outputHelp();
  });
  program
    .command('sync')
    .description(
      'Write the synced files into the repo in the current directory; with --check, write nothing and fail when one differs.',
    )
    .option('--check', 'report differences instead of writing')
    .action(({ check = false }) =>
      guarded(async () => {
        const report = await syncRepo({ check, extensions });
        process.stdout.write(`${formatSync(report, check, name)}\n`);
        return report.ok;
      }),
    );
  program
    .command('check-generated')
    .description(
      "Run the generate script of the repo in the current directory, and fail when it changed a file: that file wasn't current.",
    )
    .action(() =>
      guarded(async () => {
        const changed = await checkGenerated('.');
        process.stdout.write(
          changed.length === 0
            ? 'check-generated: every generated file is current\n'
            : `check-generated: npm run generate changed these files; review and commit them:\n${changed.map((file) => `  ${file}\n`).join('')}`,
        );
        return changed.length === 0;
      }),
    );
  program
    .command('pack-check')
    .description(
      'Pack each publishable package and prove the tarball from a scratch consumer; run after the build.',
    )
    .action(() =>
      guarded(async () =>
        (
          await packCheckRepo('.', (line) => process.stdout.write(`${line}\n`))
        ).every((r) => r.problems.length === 0),
      ),
    );
  program
    .command('changelog')
    .description(
      "Rewrite the CHANGELOG.md of the package in the current directory from its git history, with the release's git-cliff settings.",
    )
    .option('--tag <tag>', 'the tag of the release about to be made')
    .option(
      '--github-repo <repo>',
      "owner/repo to link to, instead of the package's repository",
    )
    .option(
      '--config <file>',
      'a git-cliff config to use instead of the shared one',
    )
    .action((options) =>
      guarded(async () => {
        await writeChangelog(options);
        return true;
      }),
    );
  program
    .command('check-siblings')
    .description(
      'Check that the package in the current directory accepts the version each workspace package it depends on has in this repo; with --fix, raise the ranges that leave one out.',
    )
    .option(
      '--fix',
      'raise those ranges, waiting for npm to show the versions, and run npm install; what it cannot raise it reports, without failing',
    )
    .addOption(
      new Option(
        '--commit',
        'with --fix, also commit package.json and package-lock.json',
      ).implies({ fix: true }),
    )
    .option(
      '--requires <names...>',
      'workspace packages it must depend on, by name',
    )
    .action(({ fix = false, commit = false, requires }) =>
      guarded(async () => {
        if (fix) {
          const fixed = await fixSiblings('.', { commit });
          process.stdout.write(`${formatFix(fixed, commit)}\n`);
          if (fixed.stopped !== undefined) return true;
          if (commit) commitFix(fixed);
        }
        const problems = await checkSiblings('.', requires);
        for (const problem of problems) process.stderr.write(`${problem}\n`);
        // A failure makes npm print an error block under what was just
        // explained. Only the check itself has to stop a release.
        return fix || problems.length === 0;
      }),
    );
  program
    .command('plugin-version')
    .description(
      'Write the version of the package in the current directory into its openclaw.plugin.json.',
    )
    .action(() =>
      guarded(async () => {
        await writePluginVersion();
        return true;
      }),
    );
  return program;
};
