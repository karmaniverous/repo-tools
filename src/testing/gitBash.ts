/**
 * Test helper: finds the Bash that runs this repo's hooks. Spawns Git.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

/**
 * Find Bash: on Windows Git's own, which runs a repo's hooks there. The
 * `bash` on the path can be the one that starts WSL.
 *
 * @returns Its path on Windows, else `bash`.
 */
export const gitBash = (): string =>
  process.platform === 'win32'
    ? resolve(
        execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(),
        '../../../bin/bash.exe',
      )
    : 'bash';
