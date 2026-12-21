/**
 * release-it config: the shared preset from `createReleaseItConfig`,
 * imported from `src/` by relative path.
 *
 * @module
 */
import { createReleaseItConfig } from './src/presets/releaseIt.ts';

export default createReleaseItConfig({ cwd: import.meta.dirname });
