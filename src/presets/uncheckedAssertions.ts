/**
 * ESLint rule that bans the assertions TypeScript never checks: a double one
 * (`x as unknown as T`) and `as never`. A rule of our own, rather than
 * `no-restricted-syntax` selectors, because ESLint replaces a rule's options
 * instead of merging them: a repo with its own `no-restricted-syntax` would
 * lose these bans without a word.
 *
 * @module
 */
import type { Rule } from 'eslint';

const assertion = ':matches(TSAsExpression, TSTypeAssertion)';

/** An assertion made straight on another one; `as const` changes no check. */
const double = `${assertion}[expression.type=/^TS(AsExpression|TypeAssertion)$/]:not([expression.typeAnnotation.typeName.name='const'])`;

/** Bans double assertions and `as never`; it takes no options. */
export const uncheckedAssertions: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Ban double type assertions and assertions to `never`',
    },
    messages: {
      double:
        'A double assertion turns type checking off. Build a typed value instead: a complete fixture, a factory, a schema parse, `satisfies`.',
      never:
        '`as never` fits any type, so nothing is checked. Build a typed value instead: a complete fixture, a factory, a schema parse, `satisfies`.',
    },
    schema: [],
  },
  create: (context) => ({
    [double]: (node: Rule.Node) => {
      context.report({ node, messageId: 'double' });
    },
    [`${assertion}[typeAnnotation.type='TSNeverKeyword']`]: (
      node: Rule.Node,
    ) => {
      context.report({ node, messageId: 'never' });
    },
  }),
};
