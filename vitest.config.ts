/**
 * Vitest config: the shared preset from `createVitestConfig`, imported from
 * `src/` by relative path. Coverage is reported, not gated: cover decisions
 * and error paths, not a percentage.
 *
 * @module
 */
import { createVitestConfig } from './src/presets/vitest.ts';

// Many tests start git, npm, tsc or git-cliff, or write a whole repo. With a
// worker per core, a machine with many cores starts so many at once that
// Vitest's own limit of 5 seconds is too short. The limits here only stop a
// test that hangs.
const limit = 120_000;

export default createVitestConfig({
  root: import.meta.dirname,
  test: { maxWorkers: 4, testTimeout: limit, hookTimeout: limit },
});
