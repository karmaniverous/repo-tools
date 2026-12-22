/**
 * Formats a sync report as the lines every `sync` and `--check` run
 * prints: the detection, a result per file, what else a release needs, then
 * a summary. Pure.
 *
 * @module
 */
import { formatDetection } from '../detect/format.ts';
import type { SyncReport } from './syncRepo.ts';

/**
 * Format a sync report.
 *
 * @param report - The report.
 * @param check - Whether it was a `--check` run, which words the summary.
 * @returns The text to print.
 */
export const formatSync = (
  { detection, results, problems, ok }: SyncReport,
  check: boolean,
): string => {
  const width = Math.max(0, ...results.map((r) => r.status.length));
  const lines = results.flatMap((r) => [
    `  ${r.status.padEnd(width)}  ${r.dest}${r.note === undefined ? '' : ` (${r.note})`}`,
    ...(r.diff === undefined ? [] : [r.diff.replace(/\n$/, '')]),
  ]);
  const failed = results.filter(
    (r) => r.status === 'missing' || r.status === 'differs',
  ).length;
  const summary = check
    ? ok
      ? 'sync --check: every synced file is current'
      : [
          ...(failed > 0
            ? [
                `sync --check: ${String(failed)} file(s) differ; run repo-tools sync`,
              ]
            : []),
          ...(problems.length > 0
            ? [
                `sync --check: ${String(problems.length)} release config problem(s) to fix by hand`,
              ]
            : []),
        ].join('\n')
    : 'sync: done';
  return [
    formatDetection(detection),
    '',
    'files:',
    ...(lines.length > 0 ? lines : ['  none']),
    ...(problems.length > 0
      ? ['', 'release config:', ...problems.map((p) => `  ${p}`)]
      : []),
    '',
    summary,
  ].join('\n');
};
