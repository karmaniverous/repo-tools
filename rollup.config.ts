/**
 * Rollup config: the shared preset from `createRollupConfig`, imported from
 * `src/` by relative path. One entry per public subpath, the TypeDoc plugin, and the
 * `repo-tools` CLI.
 *
 * @module
 */
import { createRollupConfig } from './src/presets/rollup.ts';

export default createRollupConfig({
  entries: {
    index: 'src/index.ts',
    eslint: 'src/presets/eslint.ts',
    knip: 'src/presets/knip.ts',
    'release-it': 'src/presets/releaseIt.ts',
    rollup: 'src/presets/rollup.ts',
    'typedoc-plugin': 'src/typedoc/plugin.ts',
    vitest: 'src/presets/vitest.ts',
  },
  bin: { 'repo-tools': 'src/cli/repo-tools/index.ts' },
});
