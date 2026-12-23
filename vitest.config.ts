/**
 * Vitest config: the shared preset from `createVitestConfig`, imported from
 * `src/` by relative path. Coverage is reported, not gated: cover decisions
 * and error paths, not a percentage.
 *
 * @module
 */
import { createVitestConfig } from './src/presets/vitest.ts';

// Many tests start git, npm, tsc or git-cliff, or write a whole repo. Vitest
// runs almost as many workers as there are cores, so a machine with many cores
// starts so many at once that a test can stall for longer than Vitest's own
// limit of 5 seconds. A limit can't stop a program a test waits for
// synchronously: the test fails once that program ends.
const limit = 120_000;

export default createVitestConfig({
  root: import.meta.dirname,
  test: { maxWorkers: 4, testTimeout: limit, hookTimeout: limit },
});
