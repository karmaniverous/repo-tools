/**
 * ESLint rule for a `SKILL.md`, the file an agent loads as a skill: its front
 * matter is YAML with a `name`, the same as its folder's, and a `description`,
 * and neither the description nor the file is longer than allowed. An agent
 * skips or cuts a skill that breaks one of these, and says nothing.
 *
 * @module
 */
import { basename, dirname } from 'node:path';

import type { Rule } from 'eslint';
import { parse } from 'yaml';
import { z } from 'zod';

const frontMatterSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
});

/** The front matter's text, without its fences. */
const frontMatterOf = (text: string): string =>
  /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1] ?? '';

/** What the front matter says, or why it can't be read. */
const readFrontMatter = (text: string) => {
  try {
    const { data, error } = frontMatterSchema.safeParse(parse(text));
    return { data, why: error && z.prettifyError(error) };
  } catch (error) {
    return { data: undefined, why: String(error) };
  }
};

/** How long a skill may be, in characters. */
export const skillLimitsSchema = z.strictObject({
  /** The most characters a description may have; 1024 by default, the most that the format allows. */
  maxDescription: z.int().positive().max(1024).default(1024),
  /** The most characters the whole file may have; no limit when absent. */
  maxLength: z.int().positive().optional(),
});

/** Wants a skill that an agent can load. Its one option is a {@link skillLimitsSchema}. */
export const skillFile: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Require a SKILL.md that an agent can load' },
    messages: {
      description:
        'The description has {{length}} characters; the most allowed is {{max}}.',
      frontMatter: "Can't read this skill's front matter: {{why}}",
      length:
        'The file has {{length}} characters; the most allowed is {{max}}. Move some of it to a file that this one links to.',
      name: 'The skill is named "{{name}}", but its folder is "{{folder}}".',
    },
    schema: [{ type: 'object' }],
  },
  create: (context) => ({
    root: () => {
      const { maxDescription, maxLength = Infinity } = skillLimitsSchema.parse(
        context.options[0] ?? {},
      );
      const { text } = context.sourceCode;
      const loc = { line: 1, column: 0 };
      if (text.length > maxLength)
        context.report({
          loc,
          messageId: 'length',
          data: { length: String(text.length), max: String(maxLength) },
        });
      const { data, why = '' } = readFrontMatter(frontMatterOf(text));
      if (!data) {
        context.report({ loc, messageId: 'frontMatter', data: { why } });
        return;
      }
      const { name, description } = data;
      const folder = basename(dirname(context.filename));
      if (name !== folder)
        context.report({ loc, messageId: 'name', data: { name, folder } });
      if (description.length > maxDescription)
        context.report({
          loc,
          messageId: 'description',
          data: {
            length: String(description.length),
            max: String(maxDescription),
          },
        });
    },
  }),
};
