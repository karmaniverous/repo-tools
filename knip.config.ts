/**
 * knip config: the shared preset from `createKnipConfig`, imported from
 * `src/` by relative path, plus this repo's preset entry points and scripts.
 *
 * @module
 */
import { createKnipConfig } from './src/presets/knip.ts';

export default createKnipConfig({
  overrides: {
    '.': {
      entry: ['src/presets/!(*.test).ts', 'scripts/*.ts'],
      project: ['scripts/**/*.ts'],
      // Installed so the lefthook preset's tests can validate it.
      ignoreDependencies: ['lefthook'],
    },
  },
});
