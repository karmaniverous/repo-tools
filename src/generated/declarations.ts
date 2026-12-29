/**
 * Writes what a module declares into a JSON file: every Zod schema with its
 * limits and defaults, every constant, list and table, and the name of every
 * export. The file is generated and committed, so that a change to any of
 * them shows in the diff. Reads the repo's Prettier config; writes one file.
 *
 * @module
 */
import { writeFile } from 'node:fs/promises';
import { inspect } from 'node:util';

import { format, resolveConfig } from 'prettier';
import { z } from 'zod';

const isSchema = (value: unknown): value is z.core.$ZodType =>
  typeof value === 'object' && value !== null && '_zod' in value;

/** A list's items by their `name`, if each has one of its own, so that a new item doesn't move the others. */
const entriesOf = (list: readonly unknown[]): [string, unknown][] => {
  const names = list.flatMap((item) =>
    typeof item === 'object' &&
    item !== null &&
    'name' in item &&
    typeof item.name === 'string'
      ? [item.name]
      : [],
  );
  const named = new Set(names).size === list.length;
  return list.map((item, i) => [named ? names[i] : String(i), item]);
};

/** What a module declares, as plain JSON. */
interface Declarations {
  /** Every value by its name, in alphabetical order. A schema shows as a `$ref`, a function as `[function]`. */
  values: Record<string, unknown>;
  /** The JSON Schema of what each schema accepts, by the name or the path it has in `values`. */
  schemas: Record<string, unknown>;
}

/**
 * Describe what a module declares. Left out of a schema: its own code
 * (`refine`, `transform`), which only a test can check, and its description.
 *
 * @param declarations - The declarations by name, such as a module imported with `import *`.
 * @returns The description.
 */
export const describeDeclarations = (
  declarations: Readonly<Record<string, unknown>>,
): Declarations => {
  const byName = ([a]: [string, unknown], [b]: [string, unknown]) =>
    a < b ? -1 : 1;
  const top = Object.entries(declarations).sort(byName);
  const registry = z.registry<{ id: string }>();
  // First, so that a schema goes by the name it is exported under.
  for (const [name, value] of top)
    if (isSchema(value) && !registry.has(value))
      registry.add(value, { id: name });

  const describe = (
    value: unknown,
    path: string,
    above: readonly unknown[],
  ): unknown => {
    if (isSchema(value)) {
      if (!registry.has(value)) registry.add(value, { id: path });
      return { $ref: `#${registry.get(value)!.id}` };
    }
    if (typeof value === 'function') return '[function]';
    if (typeof value !== 'object' || value === null)
      return value === null ||
        typeof value === 'string' ||
        typeof value === 'boolean' ||
        Number.isFinite(value)
        ? value
        : `[${inspect(value)}]`;
    if (above.includes(value)) return '[circular]';
    if (value instanceof RegExp || value instanceof URL) return String(value);
    if (value instanceof Date) return value.toJSON();
    const describeAll = (entries: Iterable<[unknown, unknown]>) =>
      Object.fromEntries(
        [...entries].map(([key, item]) => [
          String(key),
          describe(item, `${path}.${String(key)}`, [...above, value]),
        ]),
      );
    if (value instanceof Map) return describeAll(value);
    const list: unknown = value instanceof Set ? [...value] : value;
    if (!Array.isArray(list)) return describeAll(Object.entries(value));
    const items = describeAll(entriesOf(list));
    return Object.keys(items).every((key, i) => key === String(i))
      ? Object.values(items)
      : items;
  };
  const values = Object.fromEntries(
    top.map(([name, value]) => [name, describe(value, name, [])]),
  );

  const { schemas } = z.toJSONSchema(registry, {
    io: 'input',
    unrepresentable: 'any',
    uri: (id) => `#${id}`,
    override: ({ jsonSchema }) => {
      delete jsonSchema.description;
    },
  });
  return {
    values,
    schemas: Object.fromEntries(
      Object.entries(schemas)
        .sort(byName)
        .map(([id, { $schema: _, $id: __, ...schema }]) => [id, schema]),
    ),
  };
};

/**
 * Write what a module declares to a file, formatted as Prettier would: every
 * constant, list, table and Zod schema, and the name of every export.
 *
 * @param file - The file.
 * @param declarations - The declarations by name.
 *
 * @example
 * ```ts
 * import * as config from '../src/config/index.ts';
 *
 * await writeDeclarations('declarations.json', config);
 * ```
 */
export const writeDeclarations = async (
  file: string,
  declarations: Readonly<Record<string, unknown>>,
): Promise<void> => {
  const text = JSON.stringify(describeDeclarations(declarations));
  await writeFile(
    file,
    await format(text, { ...(await resolveConfig(file)), parser: 'json' }),
  );
};
