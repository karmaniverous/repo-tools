/**
 * `createVitestConfig`: Vitest, with V8 coverage over `src/` set up for
 * `vitest run --coverage` but off otherwise; `app` runs in jsdom and covers
 * `.tsx`. Its time limits allow for a busy machine. Tests in `dist/` and `.rollup.cache/` don't run.
 * The repo's own options merge over it. Loaded by Vitest, so it imports
 * `vitest` (a peer).
 *
 * @module
 */
import './testMeta.ts';

import {
  configDefaults,
  defineConfig,
  mergeConfig,
  type ViteUserConfig,
} from 'vitest/config';

import type { Kind } from '../detect/schema.ts';
import { resolveKinds } from './kinds.ts';

/**
 * The limit on a test, a hook and the shutdown, in milliseconds. Vitest's own
 * (5 seconds for a test, 10 for the others) run out on a busy machine.
 */
const timeLimit = 30_000;

/** Options for {@link createVitestConfig}: the kinds, then any Vitest config, merged over the preset. */
export type VitestOptions = ViteUserConfig & {
  /** The package's kinds; `app` runs in jsdom and covers `.tsx`. Detected from the package at `root` (the current directory by default) when absent. */
  kinds?: Kind[];
};

/**
 * Build a package's Vitest config. A test, a hook and the shutdown may each
 * take 30 seconds, and `expect.poll` waits up to 10. Tests in `dist/` and
 * `.rollup.cache/` don't run.
 *
 * @param options - `kinds`, and Vitest config merged over the preset with
 * Vitest's `mergeConfig` (objects merge, arrays concatenate).
 * @returns The Vitest config.
 * @throws Error on an unknown kind, or no `package.json` to detect kinds from.
 *
 * @example
 * ```ts
 * export default createVitestConfig({ test: { testTimeout: 60_000 } });
 * ```
 */
export const createVitestConfig = async (
  options: VitestOptions = {},
): Promise<ViteUserConfig> => {
  const { kinds: given, ...rest } = options;
  const kinds = await resolveKinds(
    given,
    'createVitestConfig',
    rest.root ?? process.cwd(),
  );
  const app = kinds.includes('app');
  const sources = app ? 'src/**/*.{ts,tsx}' : 'src/**/*.ts';
  const preset = defineConfig({
    test: {
      environment: app ? 'jsdom' : 'node',
      // Vitest leaves out only node_modules and .git itself. The Rollup
      // TypeScript plugin's cache can hold compiled copies of the tests.
      exclude: [...configDefaults.exclude, '**/dist/**', '**/.rollup.cache/**'],
      testTimeout: timeLimit,
      hookTimeout: timeLimit,
      teardownTimeout: timeLimit,
      // Vitest's own is 1 second. Keep it below the test's limit: a poll that
      // never passes then reports its own assertion, not a timeout.
      expect: { poll: { timeout: 10_000 } },
      coverage: {
        // For `vitest run --coverage`: no run reports it unasked.
        enabled: false,
        provider: 'v8',
        reporter: ['text', 'lcov'],
        include: [sources],
        exclude: [sources.replace('*.', '*.{test,spec}.')],
      },
    },
  });
  return mergeConfig(preset, rest);
};
