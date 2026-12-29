/**
 * Why a test exists, for Vitest's `meta`. Types only: every test and
 * `describe` has them in a TypeScript program that includes a file which
 * imports the preset, as `vitest.config.ts` does. Which harms there are is
 * ESLint's to say (`./justifyTests.ts`), so that a repo adds its own in one
 * place.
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
