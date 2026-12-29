/**
 * ESLint rule that wants every Vitest test to say why it exists: `harm` and
 * `catches` in its `meta`, or in that of a `describe` around it, whose `meta`
 * Vitest passes down. It reads what is written in place: a `meta` in a
 * variable counts as missing. It follows a renamed import and a variable made
 * from `it`, but not `import *`, a test function imported under a name of its
 * own (`dbTest`), or the `it` that a `describe` hands to its callback. Whether
 * `catches` is true is the reviewer's to say.
 *
 * @module
 */
import type { Rule, Scope, SourceCode } from 'eslint';

import { justifyTestsSchema, sharedHarms } from './testHarms.ts';

type Call = Extract<
  Parameters<SourceCode['getScope']>[0],
  { type: 'CallExpression' }
>;
type Node = Call['callee'] | Call['arguments'][number];

const suites = ['describe', 'suite'];
const tests = ['it', 'test'];

/** What takes an argument first, and returns the function that defines the test. */
const parameterized = ['each', 'extend', 'for', 'override', 'runIf', 'skipIf'];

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
  'todo',
];

/** The expression a call starts from and the members it goes through, outermost last. */
const chainOf = (node: Node): { root: Node; members: string[] } => {
  if (node.type === 'CallExpression') return chainOf(node.callee);
  if (node.type === 'TaggedTemplateExpression') return chainOf(node.tag);
  if (node.type !== 'MemberExpression') return { root: node, members: [] };
  const { root, members } = chainOf(node.object);
  const name = node.property.type === 'Identifier' ? node.property.name : '';
  return { root, members: [...members, name] };
};

/** A name's variable in the innermost scope that has it; a global has none. */
const variableOf = (
  name: string,
  from: Scope.Scope,
): Scope.Variable | undefined => {
  for (let scope: Scope.Scope | null = from; scope; scope = scope.upper) {
    const variable = scope.set.get(name);
    if (variable) return variable;
  }
  return undefined;
};

/**
 * What an expression is of Vitest's: `it.only.each` is `['it', 'only', 'each']`,
 * also when `it` was imported under another name, or is a variable made from
 * it. Nothing for anything else, such as a variable that happens to be
 * called `it`.
 */
const vitestPath = (
  node: Node,
  scope: Scope.Scope,
  seen: readonly Scope.Variable[] = [],
): string[] | undefined => {
  const { root, members } = chainOf(node);
  if (
    root.type !== 'Identifier' ||
    !members.every((name) => modifiers.includes(name))
  )
    return undefined;
  const variable = variableOf(root.name, scope);
  const def = variable?.defs.at(0);
  if (variable && def?.type === 'Variable') {
    const { id, init } = def.node;
    if (id.type !== 'Identifier' || !init || seen.includes(variable))
      return undefined;
    const from =
      vitestPath(init, variable.scope, [...seen, variable]) ??
      // `const it = dbTest.extend(…)`: whatever `dbTest` is, this is a test.
      (tests.includes(root.name) && chainOf(init).members.includes('extend')
        ? [root.name]
        : undefined);
    return from && [...from, ...members];
  }
  if (def && def.type !== 'ImportBinding') return undefined;
  const name =
    def?.node.type === 'ImportSpecifier' &&
    def.node.imported.type === 'Identifier'
      ? def.node.imported.name
      : root.name;
  return [...tests, ...suites].includes(name) ? [name, ...members] : undefined;
};

/** What a call defines, if anything. */
const definitionOf = (
  call: Call,
  { sourceCode }: Rule.RuleContext,
): 'suite' | 'test' | undefined => {
  const path = vitestPath(call.callee, sourceCode.getScope(call));
  if (
    !path ||
    // `it.each(cases)` alone defines nothing yet; the call after it does.
    (call.callee.type === 'MemberExpression' &&
      parameterized.includes(path.at(-1) ?? ''))
  )
    return undefined;
  if (path.some((name) => suites.includes(name))) return 'suite';
  // `it.todo('a')` has no test yet.
  return path.includes('todo') ? undefined : 'test';
};

/** The value of a property written out in an object literal. */
const valueOf = (object: Node | undefined, name: string): Node | undefined => {
  if (object?.type !== 'ObjectExpression') return undefined;
  for (const property of object.properties)
    if (
      property.type === 'Property' &&
      !property.computed &&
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
        'Say which bug this test catches, in one concrete sentence of plain text: `catches` in its `meta`, or in that of a `describe` around it.',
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
