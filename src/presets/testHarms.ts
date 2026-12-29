/**
 * The harms a test may prevent: the shared list, and the schema by which a
 * repo adds its own to it.
 *
 * @module
 */
import { z } from 'zod';

/**
 * Each shared harm, and what goes wrong for someone if the bug ships. There
 * is no "other": a harm that fits nothing here is a repo's own to add.
 */
export const sharedHarms: Readonly<Record<string, string>> = {
  access: "someone gets at what they shouldn't",
  'broken-upgrade': 'a working installation stops working after an update',
  'data-loss': 'data is lost, overwritten or damaged',
  money: "something costs money that it shouldn't",
  secrets: 'a password, key or token gets out',
  'silent-failure': "something doesn't work, and nothing says so",
};

/** What a repo adds: harms by name, each with its meaning. */
export const justifyTestsSchema = z.strictObject({
  /** The repo's own harms, beside the shared ones: each name with what goes wrong for someone. */
  harms: z
    .record(z.string(), z.string().trim().min(1, 'what goes wrong for someone'))
    // On the record, not its keys: Zod says only "invalid key" for those.
    .superRefine((harms, context) => {
      for (const name of Object.keys(harms)) {
        const problem = !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)
          ? 'a harm is written like-this'
          : Object.hasOwn(sharedHarms, name)
            ? 'already a shared harm: take it out of this list'
            : undefined;
        if (problem)
          context.addIssue({ code: 'custom', path: [name], message: problem });
      }
    })
    .default({}),
});
