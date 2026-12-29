/**
 * Why a test exists, for Vitest's `meta`. Types only: a package whose
 * `vitest.config.ts` imports the preset has them on every test and
 * `describe`. Which harms there are is ESLint's to say (`./justifyTests.ts`),
 * so that a repo adds its own in one place.
 *
 * @module
 */

declare module 'vitest' {
  interface TaskMeta {
    /** What goes wrong for someone if the bug ships: a harm that `createEslintConfig` knows. */
    harm?: string;
    /** The bug the test catches, in one concrete sentence. */
    catches?: string;
  }
}

export {};
