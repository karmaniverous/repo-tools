/**
 * Formats a detection as the lines every `sync` and `--check` run prints:
 * the shape, then one line per package with its kinds, `bin`,
 * releases and template status; pure.
 *
 * @module
 */
import type { DetectedPackage, Detection } from './schema.ts';

const formatPackage = ({
  dir,
  name,
  kinds,
  bin,
  template,
  releases,
}: DetectedPackage): string => {
  const label = name === undefined ? dir : `${dir} (${name})`;
  const traits = [
    ...kinds,
    ...(bin ? ['bin'] : []),
    // A library always does.
    ...(releases && !kinds.includes('library') ? ['releases'] : []),
  ];
  const described = traits.length > 0 ? traits.join(', ') : 'no kinds';
  return `  ${label}: ${described}${template ? '; template package, no synced files' : ''}`;
};

/**
 * Format a detection for printing.
 *
 * @param detection - The result of `detectRepo`.
 * @returns One line for the shape, then one line per package.
 */
export const formatDetection = (detection: Detection): string =>
  [
    `shape: ${detection.shape}`,
    ...(detection.packages.length > 0
      ? detection.packages.map(formatPackage)
      : ['  no packages']),
  ].join('\n');
