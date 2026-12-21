/**
 * Managed keys in `package.json`: a template names canonical `scripts`,
 * replaced when they differ, and `scriptDefaults`, added only when missing.
 * Every other key and script is the repo's. Pure.
 *
 * @module
 */
import { z } from 'zod';

import { parseJson } from './json';

const scriptMapSchema = z.record(z.string(), z.string());

const parseOrThrow = <T>(
  schema: z.ZodType<T>,
  value: unknown,
  where: string,
): T => {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new Error(`${where}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

/** A `package.json` template: only `scripts` and `scriptDefaults`. */
const packageTemplateSchema = z.strictObject({
  /** Canonical scripts: added when missing, replaced when different. */
  scripts: scriptMapSchema.default({}),
  /** The repo's defaults: added when missing, never compared. */
  scriptDefaults: scriptMapSchema.default({}),
});

/** A parsed `package.json` template. */
export type PackageTemplate = z.output<typeof packageTemplateSchema>;

/**
 * Parse each part of a `package.json` template and join them.
 *
 * @param parts - Each contributing template's source and text, in order.
 * @returns The joined template.
 * @throws Error naming the source when a part is invalid or names a script another part (or the same part) already names.
 */
export const composePackageTemplate = (
  parts: readonly { source: string; content: string }[],
): PackageTemplate => {
  const joined: PackageTemplate = { scripts: {}, scriptDefaults: {} };
  for (const { source, content } of parts) {
    const parsed = packageTemplateSchema.safeParse(parseJson(content, source));
    if (!parsed.success)
      throw new Error(`${source}: ${z.prettifyError(parsed.error)}`);
    for (const key of ['scripts', 'scriptDefaults'] as const)
      for (const [name, value] of Object.entries(parsed.data[key])) {
        if (
          Object.hasOwn(joined.scripts, name) ||
          Object.hasOwn(joined.scriptDefaults, name)
        )
          throw new Error(
            `${source}: script "${name}" is already named by another template`,
          );
        joined[key][name] = value;
      }
  }
  return joined;
};

const manifestSchema = z.record(z.string(), z.unknown());

/** What one `package.json` compares and, when they differ, writes. */
export interface KeysPlan {
  /** The managed scripts as they are, one line each. */
  current: string;
  /** The managed scripts as they should be, one line each. */
  expected: string;
  /** The manifest to write, as an object. */
  next: Record<string, unknown>;
}

const view = (entries: readonly [string, string | undefined][]): string =>
  entries
    .map(
      ([name, value]) =>
        `${JSON.stringify(name)}: ${value === undefined ? '(missing)' : JSON.stringify(value)}`,
    )
    .join('\n');

/**
 * Plan one `package.json`. A changed script keeps its place; a missing one
 * is added after the repo's own.
 *
 * @param dest - The file's destination, for messages.
 * @param existing - The file's text.
 * @param template - The joined template.
 * @returns The plan.
 * @throws Error naming the file when it is not a JSON object with string scripts.
 */
export const planManagedKeys = (
  dest: string,
  existing: string,
  template: PackageTemplate,
): KeysPlan => {
  const manifest = parseOrThrow(
    manifestSchema,
    parseJson(existing, dest),
    dest,
  );
  const scripts =
    parseOrThrow(
      scriptMapSchema.optional(),
      manifest.scripts,
      `${dest} scripts`,
    ) ?? {};
  const has = (name: string) => Object.hasOwn(scripts, name);
  const expected: [string, string][] = [
    ...Object.entries(template.scripts),
    ...Object.entries(template.scriptDefaults).map(
      ([name, value]): [string, string] => [
        name,
        has(name) ? scripts[name] : value,
      ],
    ),
  ];
  return {
    current: view(
      expected.map(([name]) => [name, has(name) ? scripts[name] : undefined]),
    ),
    expected: view(expected),
    next: {
      ...manifest,
      scripts: { ...scripts, ...Object.fromEntries(expected) },
    },
  };
};
