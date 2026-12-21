/**
 * `@karmaniverous/repo-tools`: shared tooling for karmaniverous repos. This
 * release detects a repo's shape and each package's kinds and `bin`.
 *
 * @packageDocumentation
 */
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
