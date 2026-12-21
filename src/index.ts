/**
 * `@karmaniverous/repo-tools`: shared tooling for karmaniverous repos. This
 * release detects a repo's shape and each package's kinds, `bin` and
 * template status, and syncs the shared files (`sync`, `sync --check`),
 * with an extension API for packages that layer their own templates.
 *
 * @packageDocumentation
 */
export { createProgram, type ProgramOptions } from './cli/repo-tools/program';
export { detectRepo } from './detect/detectRepo';
export { formatDetection } from './detect/format';
export {
  type DetectedPackage,
  detectedPackageSchema,
  type Detection,
  detectionSchema,
  type Kind,
  kindSchema,
  type Shape,
  shapeSchema,
} from './detect/schema';
export {
  defineExtension,
  type Extension,
  type ExtensionInput,
  extensionSchema,
} from './sync/extension';
export { type Folder, folderSchema } from './sync/folders';
export { formatSync } from './sync/formatSync';
export { checkExtensions } from './sync/loadCatalog';
export { type Ownership, ownershipOf, ownershipSchema } from './sync/ownership';
export {
  type SyncOptions,
  syncRepo,
  type SyncReport,
  type SyncResult,
  type SyncStatus,
} from './sync/syncRepo';
export { builtInTokens } from './sync/tokens';
