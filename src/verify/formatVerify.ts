/**
 * The lines a `verify` run prints: a heading per step, the gates it skips,
 * and its outcome. Pure.
 *
 * @module
 */
import type { SkippedGate, VerifyStep } from './plan.ts';

/**
 * Describe a step as its heading.
 *
 * @param step - The step.
 * @returns What it runs, and where.
 */
export const describeStep = (step: VerifyStep): string => {
  switch (step.kind) {
    case 'sync':
      return 'repo-tools sync --check';
    case 'pack':
      return `pack check: ${step.dirs.join(', ')}`;
    case 'script':
      return `npm run ${step.script}${step.dir === '.' ? '' : ` in ${step.dir}`}`;
  }
};

/**
 * Format the gates a run skips, grouped by reason.
 *
 * @param skipped - The skipped gates.
 * @returns One line per package and reason, or nothing when none are skipped.
 */
export const formatSkipped = (skipped: readonly SkippedGate[]): string[] => {
  const groups = new Map<string, string[]>();
  for (const { dir, gate, reason } of skipped) {
    const key = `${dir === '.' ? 'root' : dir} (${reason})`;
    groups.set(key, [...(groups.get(key) ?? []), gate]);
  }
  return [...groups].map(
    ([where, gates]) => `verify: skipped in ${where}: ${gates.join(', ')}`,
  );
};

/**
 * Format a run's outcome.
 *
 * @param passed - How many steps passed.
 * @param failed - The step that failed, if one did.
 * @returns The closing line.
 */
export const formatOutcome = (
  passed: number,
  failed: VerifyStep | undefined,
): string =>
  failed === undefined
    ? `verify: passed (${String(passed)} steps)`
    : `verify: failed at ${describeStep(failed)} (${String(passed)} steps passed before it)`;
