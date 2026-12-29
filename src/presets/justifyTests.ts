/**
 * ESLint rule that wants every Vitest test to say why it exists: `harm` and
 * `catches` in its `meta`, or in that of a `describe` around it, whose `meta`
 * Vitest passes down. It reads what is written in place: a `meta` in a
 * variable counts as missing. Whether `catches` is true is the reviewer's to
 * say.
 *
 * @module
 */
import type { Rule, SourceCode } from 'eslint';

import { justifyTestsSchema, sharedHarms } from './testHarms.ts';

type Call = Extract<
  Parameters<SourceCode['getScope']>[0],
  { type: 'CallExpression' }
>;
type Node = Call['callee'] | Call['arguments'][number];

const suites = ['describe', 'suite'];
const tests = ['it', 'test'];

/** What takes an argument first, and returns the function that defines the test. */
const parameterized = ['each', 'for', 'runIf', 'skipIf'];

/** Every member a definition may go through: `it.concurrent.each(…)(…)`. */
const modifiers = [
  ...parameterized,
  ...suites,
  'concurrent',
  'fails',
  'only',
  'sequential',
  'shuffle',
  'skip',
];

/** The name a call starts from and the members it goes through, outermost last. */
const chainOf = (node: Node): { root: Node; members: string[] } => {
  if (node.type === 'CallExpression') return chainOf(node.callee);
  if (node.type === 'TaggedTemplateExpression') return chainOf(node.tag);
  if (node.type !== 'MemberExpression') return { root: node, members: [] };
  const { root, members } = chainOf(node.object);
  const name = node.property.type === 'Identifier' ? node.property.name : '';
  return { root, members: [...members, name] };
};

/** Whether a name is Vitest's: imported, global, or made with `.extend`; not a variable that happens to be called `it`. */
const isVitest = (
  root: Extract<Node, { type: 'Identifier' }>,
  { sourceCode }: Rule.RuleContext,
  at: Call,
): boolean => {
  for (let scope = sourceCode.getScope(at); ;) {
    const def = scope.set.get(root.name)?.defs.at(0);
    if (def)
      return (
        def.type === 'ImportBinding' ||
        (def.type === 'Variable' &&
          def.node.init?.type === 'CallExpression' &&
          chainOf(def.node.init).members.at(-1) === 'extend')
      );
    if (!scope.upper) return true;
    scope = scope.upper;
  }
};

/** What a call defines, if anything. */
const definitionOf = (
  call: Call,
  context: Rule.RuleContext,
): 'suite' | 'test' | undefined => {
  const { root, members } = chainOf(call.callee);
  if (
    root.type !== 'Identifier' ||
    ![...suites, ...tests].includes(root.name) ||
    !members.every((name) => modifiers.includes(name)) ||
    // `it.each(cases)` alone defines nothing yet; the call after it does.
    (call.callee.type === 'MemberExpression' &&
      parameterized.includes(members.at(-1) ?? '')) ||
    !isVitest(root, context, call)
  )
    return undefined;
  return [root.name, ...members].some((name) => suites.includes(name))
    ? 'suite'
    : 'test';
};

/** The value of a property written out in an object literal. */
const valueOf = (object: Node | undefined, name: string): Node | undefined => {
  if (object?.type !== 'ObjectExpression') return undefined;
  for (const property of object.properties)
    if (
      property.type === 'Property' &&
      property.key.type === 'Identifier' &&
      property.key.name === name
    )
      // A value in an object literal is an expression; only in a pattern is it anything else.
      return property.value as Node;
  return undefined;
};

/** The text written as a value; nothing when it is anything but a plain string. */
const textOf = (value: Node | undefined): string | undefined => {
  if (value?.type === 'Literal' && typeof value.value === 'string')
    return value.value.trim();
  return value?.type === 'TemplateLiteral' && value.expressions.length === 0
    ? value.quasis[0].value.raw.trim()
    : undefined;
};

/** Wants `harm` and `catches` for every test; its one option adds harms to the shared ones. */
export const justifyTests: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Require every test to say why it exists' },
    messages: {
      catches:
        'Say which bug this test catches, in one concrete sentence: `catches` in its `meta`, or in that of a `describe` around it.',
      harm: 'Say what goes wrong for someone if the bug ships: `harm` in the `meta` of this test, or of a `describe` around it. One of: {{ harms }}. If none fits, the test may not be worth having.',
    },
    // The options are checked by the schema they are parsed with.
    schema: false,
  },
  create: (context) => {
    const harms = {
      ...sharedHarms,
      ...justifyTestsSchema.parse(context.options[0] ?? {}).harms,
    };
    return {
      CallExpression: (node) => {
        if (definitionOf(node, context) !== 'test') return;
        const metas = [node, ...context.sourceCode.getAncestors(node).reverse()]
          .filter((n) => n.type === 'CallExpression')
          .filter((n) => n === node || definitionOf(n, context) === 'suite')
          .map((n) => valueOf(n.arguments[1], 'meta'));
        /** A field's text from the innermost `meta` that has it, as Vitest merges them. */
        const field = (name: string) =>
          textOf(
            metas
              .map((meta) => valueOf(meta, name))
              .find((value) => value !== undefined),
          );
        if (!Object.hasOwn(harms, field('harm') ?? ''))
          context.report({
            node: node.callee,
            messageId: 'harm',
            data: { harms: Object.keys(harms).join(', ') },
          });
        if (!field('catches'))
          context.report({ node: node.callee, messageId: 'catches' });
      },
    };
  },
};
