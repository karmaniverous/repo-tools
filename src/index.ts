/**
 * `@karmaniverous/repo-tools`: shared tooling for karmaniverous repos. This
 * release detects a repo's shape and each package's kinds, `bin` and
 * template status, and syncs the shared files (`sync`, `sync --check`),
 * with an extension API for packages that layer their own templates.
 *
 * @packageDocumentation
 */
export {
  createProgram,
  type ProgramOptions,
} from './cli/repo-tools/program.ts';
export { detectRepo } from './detect/detectRepo.ts';
export { formatDetection } from './detect/format.ts';
export {
  type DetectedPackage,
  detectedPackageSchema,
  type Detection,
  detectionSchema,
  type Kind,
  kindSchema,
  type Shape,
  shapeSchema,
} from './detect/schema.ts';
export {
  defineExtension,
  type Extension,
  type ExtensionInput,
  extensionSchema,
} from './sync/extension.ts';
export { type Folder, folderSchema } from './sync/folders.ts';
export { formatSync } from './sync/formatSync.ts';
export { checkExtensions } from './sync/loadCatalog.ts';
export {
  type Ownership,
  ownershipOf,
  ownershipSchema,
} from './sync/ownership.ts';
export {
  type SyncOptions,
  syncRepo,
  type SyncReport,
  type SyncResult,
  type SyncStatus,
} from './sync/syncRepo.ts';
export { builtInTokens } from './sync/tokens.ts';
