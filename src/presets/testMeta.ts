/**
 * Why a test exists, for Vitest's `meta`. Types only: every test and
 * `describe` has them in a TypeScript program that includes a file which
 * imports the preset, as `vitest.config.ts` does. Which harms there are is
 * for the repo's `AGENTS.md` to say, so `harm` is any string here.
 *
 * @module
 */

declare module 'vitest' {
  interface TaskMeta {
    /** What goes wrong for someone if the bug ships: one that the repo's `AGENTS.md` lists. */
    harm?: string;
    /** The bug the test catches, in one concrete sentence. */
    catches?: string;
  }
}

export {};
