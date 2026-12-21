import { describe, expect, it } from 'vitest';

import { version } from '../../../package.json';
import { createProgram } from './program';

const run = async (args: string[]) => {
  let out = '';
  const program = createProgram()
    .exitOverride()
    .configureOutput({
      writeOut: (s) => {
        out += s;
      },
    });
  try {
    await program.parseAsync(args, { from: 'user' });
  } catch {
    // exitOverride throws after --version and --help; the output is what matters.
  }
  return out;
};

describe('repo-tools program', () => {
  it('prints its help when run with no command', async () => {
    expect(await run([])).toMatch(/^Usage: repo-tools/);
  });

  it('prints the package version', async () => {
    expect((await run(['--version'])).trim()).toBe(version);
  });
});
