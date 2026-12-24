/**
 * Zod schemas for what detection reports: the repo's shape, and each
 * package's directory, name, additive kinds, whether it ships a `bin`,
 * whether it is a template package and whether it makes releases.
 *
 * @module
 */
import { z } from 'zod';

/** The kinds a package can have; they add up (a published service is `library` and `service`). */
export const kindSchema = z.enum(['library', 'service', 'app']);

/** A package kind: `library`, `service` or `app`. */
export type Kind = z.infer<typeof kindSchema>;

/** The repo's shape: `workspaces` when the root `package.json` declares `workspaces`, otherwise `root`. */
export const shapeSchema = z.enum(['root', 'workspaces']);

/** A repo shape: `root` or `workspaces`. */
export type Shape = z.infer<typeof shapeSchema>;

/** One detected package. */
export const detectedPackageSchema = z.object({
  /** Directory relative to the repo root, with `/` separators; `.` for the root package. */
  dir: z.string(),
  /** The package's `name`, when it has one. */
  name: z.string().optional(),
  /** The package's kinds, in the order `library`, `service`, `app`. */
  kinds: z.array(kindSchema),
  /** Whether the package declares a `bin`, which adds the CLI checks. */
  bin: z.boolean(),
  /** Whether it has an API to document: `false` when it declares a `bin` and no entry point to import. */
  api: z.boolean(),
  /** Whether it is a template package: undotted `gitignore`, `npmrc` or `nvmrc` beside its `package.json`; it gets no synced files. */
  template: z.boolean(),
  /** Whether it makes releases: it is published, or has a `release` script. */
  releases: z.boolean(),
});

/** One detected package. */
export type DetectedPackage = z.infer<typeof detectedPackageSchema>;

/** The result of detecting a repo. */
export const detectionSchema = z.object({
  /** Absolute path of the repo root. */
  root: z.string(),
  /** The repo's shape. */
  shape: shapeSchema,
  /** The root package in the `root` shape; each workspace package, sorted by directory, in the `workspaces` shape. */
  packages: z.array(detectedPackageSchema),
});

/** The result of detecting a repo. */
export type Detection = z.infer<typeof detectionSchema>;
