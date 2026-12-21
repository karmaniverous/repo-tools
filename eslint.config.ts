/**
 * ESLint config: the shared level from `createEslintConfig`, imported from
 * `src/` by relative path so repo-tools lints itself without a build. The
 * templates import `@karmaniverous/repo-tools` by name, so the pack check
 * lints them where they run: in a repo synced from the packed tarball.
 *
 * @module
 */
import { createEslintConfig } from './src/presets/eslint.ts';

export default createEslintConfig({
  ignores: ['templates/**'],
  maxLines: 300,
  tsconfigRootDir: import.meta.dirname,
});
