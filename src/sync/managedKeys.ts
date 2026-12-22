/**
 * Managed keys in `package.json`: a template names canonical `scripts`,
 * replaced when they differ, and `scriptDefaults`, added only when missing.
 * A later layer may replace or drop a script it says it replaces. Every
 * other key and script is the repo's. Pure.
 *
 * @module
 */
import { z } from 'zod';

import { parseOrThrow } from '../util/parseOrThrow.ts';
import type { Template } from './discover.ts';
import { parseJson } from './json.ts';

const scriptMapSchema = z.record(z.string(), z.string());

/** A `package.json` template: only `scripts` and `scriptDefaults`. */
const packageTemplateSchema = z.strictObject({
  /** Canonical scripts: added when missing, replaced when different; `null` drops one an earlier layer names, leaving it to the repo. */
  scripts: z.record(z.string(), z.string().nullable()).default({}),
  /** The repo's defaults: added when missing, never compared. */
  scriptDefaults: scriptMapSchema.default({}),
});

/** The joined `package.json` templates. */
export type PackageTemplate = Record<
  'scripts' | 'scriptDefaults',
  Record<string, string>
>;

/** What joining needs of a contributing template. */
export type PackagePart = Pick<
  Template,
  'layer' | 'source' | 'content' | 'replacesScripts'
>;

const parsePart = ({ source, content }: PackagePart) =>
  parseOrThrow(packageTemplateSchema, parseJson(content, source), source);

/**
 * The scripts a `package.json` template names, dropped ones included.
 *
 * @param part - The template.
 * @returns The names.
 * @throws Error naming the source when it is invalid.
 */
export const scriptNamesOf = (part: PackagePart): string[] =>
  Object.values(parsePart(part)).flatMap((map) => Object.keys(map));

const without = (
  map: Readonly<Record<string, string>>,
  name: string,
): Record<string, string> =>
  Object.fromEntries(Object.entries(map).filter(([key]) => key !== name));

/**
 * Parse each part of a `package.json` template and join them.
 *
 * @param parts - The contributing templates, in composition order.
 * @returns The joined template.
 * @throws Error naming the source when a part is invalid, names a script twice, or replaces or drops one its layer doesn't list.
 */
export const composePackageTemplate = (
  parts: readonly PackagePart[],
): PackageTemplate => {
  const joined: PackageTemplate = { scripts: {}, scriptDefaults: {} };
  const namedBy = new Map<string, number>();
  for (const part of parts) {
    const { layer, replacesScripts, source } = part;
    const parsed = parsePart(part);
    for (const key of ['scripts', 'scriptDefaults'] as const)
      for (const [name, value] of Object.entries(parsed[key])) {
        const earlier = namedBy.get(name);
        const listed = replacesScripts.includes(name);
        if (value === null && !listed)
          throw new Error(
            `${source}: script "${name}" is null; list it in replacesScripts to drop it`,
          );
        if (earlier !== undefined) {
          if (earlier === layer || !listed)
            throw new Error(
              `${source}: script "${name}" is already named by another template${earlier === layer ? '' : '; list it in replacesScripts to replace it'}`,
            );
          joined.scripts = without(joined.scripts, name);
          joined.scriptDefaults = without(joined.scriptDefaults, name);
        }
        namedBy.set(name, layer);
        if (value !== null) joined[key][name] = value;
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
