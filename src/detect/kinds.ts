/**
 * Works out a package's kinds, `bin`, template status and releases from
 * facts it already states; pure, no file system access.
 *
 * @module
 */
import type { PackageManifest } from './manifest.ts';
import type { Kind } from './schema.ts';

/** The facts kind detection reads about one package. */
export interface PackageFacts {
  /** Directory relative to the repo root, with `/` separators; `.` for the root. */
  dir: string;
  /** The package's manifest. */
  manifest: PackageManifest;
  /** Whether a `vite.config.*` file sits beside the package's `package.json`. */
  hasViteConfig: boolean;
}

/** The directory, relative to the repo root, that holds a `service` package. */
const serviceDir = 'packages/service';

const dependsOn = (manifest: PackageManifest, dep: string): boolean =>
  dep in (manifest.dependencies ?? {}) ||
  dep in (manifest.devDependencies ?? {});

/**
 * The kinds a package has; they add up.
 *
 * - `library`: publishable (not `private`).
 * - `service`: the package at `packages/service`.
 * - `app`: private and built with Vite (a `vite.config.*` file or a `vite` dependency).
 *
 * @param facts - What the package states about itself.
 * @returns Its kinds, in the order `library`, `service`, `app`.
 */
export const detectKinds = ({
  dir,
  manifest,
  hasViteConfig,
}: PackageFacts): Kind[] => {
  const isPrivate = manifest.private === true;
  const kinds: Kind[] = [];
  if (!isPrivate) kinds.push('library');
  if (dir === serviceDir) kinds.push('service');
  if (isPrivate && (hasViteConfig || dependsOn(manifest, 'vite')))
    kinds.push('app');
  return kinds;
};

/**
 * Whether a package declares a `bin` (a non-empty string or map).
 *
 * @param manifest - The package's manifest.
 * @returns `true` when it ships at least one command.
 */
export const hasBin = ({ bin }: PackageManifest): boolean =>
  typeof bin === 'string' ? bin.length > 0 : Object.keys(bin ?? {}).length > 0;

/**
 * Whether a package has something to import, and so an API to document. One
 * that ships a command and names no entry point is only that command; any
 * other counts, since npm needs no field to load an `index.js`.
 *
 * @param manifest - The package's manifest.
 * @returns `false` when all it ships is its commands.
 */
export const hasApi = (manifest: PackageManifest): boolean =>
  !hasBin(manifest) ||
  ['exports', 'main', 'module', 'types', 'typings'].some(
    (field) => manifest[field] !== undefined,
  );

/** The undotted files that mark a template package: npm will not publish their dotted names. */
const templateMarkers: ReadonlySet<string> = new Set([
  'gitignore',
  'npmrc',
  'nvmrc',
]);

/**
 * Whether a package is a template package: one that ships undotted
 * `gitignore`, `npmrc` or `nvmrc` beside its `package.json`.
 *
 * @param files - The names of the files beside the package's `package.json`.
 * @returns `true` when any of them marks a template package.
 */
export const isTemplatePackage = (files: readonly string[]): boolean =>
  files.some((f) => templateMarkers.has(f));

/**
 * Whether a package is published: it has the `library` kind and is not a
 * template package. These get the pack check.
 *
 * @param pkg - The detected package: its kinds and template status.
 * @returns `true` when it is published.
 */
export const isPublished = ({
  kinds,
  template,
}: {
  kinds: readonly Kind[];
  template: boolean;
}): boolean => kinds.includes('library') && !template;

/**
 * Whether a package makes releases: it is published, or it has a `release`
 * script, as an app that isn't on npm does. A template package makes none.
 *
 * @param pkg - Its kinds, template status and manifest.
 * @returns `true` when it makes releases.
 */
export const makesReleases = ({
  kinds,
  template,
  manifest,
}: {
  kinds: readonly Kind[];
  template: boolean;
  manifest: PackageManifest;
}): boolean =>
  isPublished({ kinds, template }) ||
  (!template && manifest.scripts?.release !== undefined);
