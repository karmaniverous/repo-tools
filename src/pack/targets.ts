/**
 * Reads what a `package.json` promises a consumer: every file `main`,
 * `module`, `types`, `bin` and `exports` point at, each entry point a
 * consumer can import, and each command. Pure.
 *
 * @module
 */
import { z } from 'zod';

import { binCommands } from '../util/binCommands.ts';

const dependencyMapSchema = z.record(z.string(), z.string());

/** The `package.json` fields the pack check reads. */
export const packManifestSchema = z.looseObject({
  name: z.string(),
  version: z.string().optional(),
  main: z.string().optional(),
  module: z.string().optional(),
  types: z.string().optional(),
  typings: z.string().optional(),
  bin: z.union([z.string(), z.record(z.string(), z.string())]).optional(),
  exports: z.unknown().optional(),
  dependencies: dependencyMapSchema.optional(),
  optionalDependencies: dependencyMapSchema.optional(),
  peerDependencies: dependencyMapSchema.optional(),
  peerDependenciesMeta: z
    .record(z.string(), z.looseObject({ optional: z.boolean().optional() }))
    .optional(),
  files: z.array(z.string()).optional(),
});

/** The `package.json` fields the pack check reads. */
export type PackManifest = z.infer<typeof packManifestSchema>;

/** An entry point a consumer can import. */
export interface PackEntry {
  /** The specifier a consumer imports: the package name, or name plus subpath. */
  specifier: string;
  /** Each JavaScript file it loads at runtime, and how: the file `import()` reaches, then a different file `require()` reaches. Empty for a types-only entry. */
  loads: { file: string; loader: 'import' | 'require' }[];
  /** Whether it declares types. */
  types: boolean;
}

/** What a package promises its consumers. */
export interface PackTargets {
  /** Every file named, relative to the package with no leading `./`; a `*` matches any path part. */
  files: string[];
  /** The entry points, wildcard subpaths left out. */
  entries: PackEntry[];
  /** Each command and the file it runs. */
  bins: Record<string, string>;
}

interface Leaf {
  conditions: string[];
  target: string;
}

/** The conditions Node's `import()` matches. */
const importConditions: ReadonlySet<string> = new Set([
  'import',
  'module-sync',
  'node',
  'default',
]);

/**
 * The conditions Node's `require()` matches. `module-sync` is among them from
 * Node 22.12, so the pack check loads, through `require()`, what such a
 * Node would load; a CJS build that only an older Node reaches is not loaded.
 */
const requireConditions: ReadonlySet<string> = new Set([
  'require',
  'module-sync',
  'node',
  'default',
]);

/** The file a loader reaches through these leaves, when one is JavaScript. */
const reachedBy = (found: readonly Leaf[], conditions: ReadonlySet<string>) =>
  found.find(
    (l) =>
      jsFile.test(l.target) && l.conditions.every((c) => conditions.has(c)),
  )?.target;

const jsFile = /\.[cm]?js$/;

const normalize = (path: string) => path.replace(/^\.\//, '');

const leaves = (value: unknown, conditions: string[] = []): Leaf[] => {
  if (typeof value === 'string') return [{ conditions, target: value }];
  if (Array.isArray(value)) return value.flatMap((v) => leaves(v, conditions));
  if (typeof value === 'object' && value !== null)
    return Object.entries(value).flatMap(([k, v]) =>
      leaves(v, [...conditions, k]),
    );
  return [];
};

/** `exports` as a map of subpath to conditions, whatever form it was written in. */
const subpaths = (exportsField: unknown): [string, unknown][] => {
  if (exportsField === undefined) return [];
  if (
    typeof exportsField === 'object' &&
    exportsField !== null &&
    !Array.isArray(exportsField) &&
    Object.keys(exportsField).some((k) => k.startsWith('.'))
  )
    return Object.entries(exportsField);
  return [['.', exportsField]];
};

const exportEntries = (
  name: string,
  exportsField: unknown,
  topTypes: string | undefined,
): { files: string[]; entries: PackEntry[] } => {
  const files: string[] = [];
  const entries: PackEntry[] = [];
  for (const [subpath, value] of subpaths(exportsField)) {
    const found = leaves(value);
    files.push(...found.map((l) => l.target));
    if (subpath.includes('*')) continue;
    const imported = reachedBy(found, importConditions);
    const required = reachedBy(found, requireConditions);
    const loads: PackEntry['loads'] = [
      ...(imported === undefined
        ? []
        : [{ file: normalize(imported), loader: 'import' as const }]),
      ...(required === undefined || required === imported
        ? []
        : [{ file: normalize(required), loader: 'require' as const }]),
    ];
    const types =
      found.some((l) => l.conditions.includes('types')) ||
      (subpath === '.' && topTypes !== undefined);
    if (loads.length === 0 && !types) continue;
    entries.push({
      specifier: subpath === '.' ? name : `${name}${subpath.slice(1)}`,
      loads,
      types,
    });
  }
  return { files, entries };
};

/**
 * Read what a package promises its consumers.
 *
 * @param manifest - The package's manifest.
 * @returns Its named files, entry points and commands.
 */
export const packTargets = (manifest: PackManifest): PackTargets => {
  const { name, main, module, bin } = manifest;
  const types = manifest.types ?? manifest.typings;
  const bins = binCommands(name, bin);
  const fromExports = exportEntries(name, manifest.exports, types);
  const entries: PackEntry[] =
    manifest.exports !== undefined
      ? fromExports.entries
      : main !== undefined || types !== undefined
        ? [
            {
              specifier: name,
              loads:
                main === undefined
                  ? []
                  : [{ file: normalize(main), loader: 'import' as const }],
              types: types !== undefined,
            },
          ]
        : [];
  const named = [
    main,
    module,
    types,
    ...Object.values(bins),
    ...fromExports.files,
  ].filter((f): f is string => f !== undefined);
  return {
    files: [...new Set(named.map(normalize))],
    entries,
    bins: Object.fromEntries(
      Object.entries(bins).map(([k, v]) => [k, normalize(v)]),
    ),
  };
};
