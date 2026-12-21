/**
 * Vitest config: the shared preset from `createVitestConfig`, imported from
 * `src/` by relative path. Coverage is reported, not gated: cover decisions
 * and error paths, not a percentage.
 *
 * @module
 */
import { createVitestConfig } from './src/presets/vitest.ts';

export default createVitestConfig({ root: import.meta.dirname });
