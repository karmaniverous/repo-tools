/**
 * Applies the `replaceText` option where `typedoc-plugin-replace-text`
 * doesn't: it reads the option when TypeDoc converts source, which merging
 * packages (`entryPointStrategy: "packages"`) never does, so there the home
 * page and the guides would keep what `TYPEDOC_EXCLUDE` marks. Pure.
 *
 * @module
 */
import { z } from 'zod';

const optionSchema = z.object({
  replacements: z
    .array(
      z.object({
        pattern: z.string(),
        flags: z.string().default('g'),
        // The plugin also takes a function, which it calls itself.
        replace: z.string(),
      }),
    )
    .default([]),
});

/**
 * Apply the option's replacements to a page.
 *
 * @param text - The page's Markdown.
 * @param option - The `replaceText` option.
 * @returns The page with each replacement made.
 * @throws ZodError when a replacement isn't a pattern and a text.
 */
export const replaceText = (text: string, option: unknown): string =>
  optionSchema
    .parse(option)
    .replacements.reduce(
      (page, { pattern, flags, replace }) =>
        page.replace(new RegExp(pattern, flags), replace),
      text,
    );
