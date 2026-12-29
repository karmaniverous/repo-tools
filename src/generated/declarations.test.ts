import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { describeDeclarations } from './declarations.ts';

/** A module: a schema of its own, one inside a table, a constant and a function. */
const moduleOf = ({
  limit = 5,
  optional = false,
  kind = 'write',
  field = z.string(),
  retries = 3n,
  extra = {},
}: {
  limit?: number;
  optional?: boolean;
  kind?: string;
  field?: z.ZodType;
  retries?: bigint;
  extra?: Record<string, unknown>;
} = {}) => {
  const settings = z.strictObject({
    limit: optional
      ? z.number().max(limit).optional()
      : z.number().max(limit).default(1),
  });
  return {
    settings,
    routes: [
      { name: 'list', kind: 'read', body: settings },
      { name: 'remove', kind, body: z.object({ field }) },
    ],
    retries,
    run: () => undefined,
    ...extra,
  };
};

describe('describeDeclarations', () => {
  it.each([
    ['a limit', { limit: 6 }],
    ['a default taken away', { optional: true }],
    ['a word in a table', { kind: 'read' }],
    ['a schema inside a table', { field: z.string().optional() }],
    ['a value that JSON has no word for', { retries: 4n }],
    ['a new export', { extra: { stop: () => undefined } }],
  ])('shows a change to %s', (_, change) => {
    expect(describeDeclarations(moduleOf(change))).not.toEqual(
      describeDeclarations(moduleOf()),
    );
  });

  it('describes the same module the same way twice, whatever holds itself', () => {
    const node = z.object({
      get next() {
        return node.optional();
      },
    });
    const loop: Record<string, unknown> = { node };
    loop.self = loop;
    const text = () =>
      JSON.stringify(describeDeclarations(moduleOf({ extra: { loop } })));
    expect(text()).toBe(text());
  });
});
