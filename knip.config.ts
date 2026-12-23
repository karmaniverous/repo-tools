/**
 * knip config: the shared preset from `createKnipConfig`, imported from
 * `src/` by relative path, plus this repo's preset entry points and the scripts run by hand.
 *
 * @module
 */
import { createKnipConfig } from './src/presets/knip.ts';

export default createKnipConfig({
  root: import.meta.dirname,
  overrides: {
    '.': {
      entry: ['src/presets/!(*.test).ts', 'scripts/*.ts'],
    },
  },
});
