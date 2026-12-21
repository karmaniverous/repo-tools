/**
 * Plans a `verify` run: `sync --check`, the root gates, each package's gates
 * in build order, the pack check, then `verify:repo`; a script a package
 * lacks is skipped. Pure.
 *
 * @module
 */
import type { Shape } from '../detect/schema.ts';

/** The scripts `verify` runs at the root, in order. */
const rootScripts = [
  'format:check',
  'lint',
  'typecheck',
  'knip',
  'docs',
] as const;

/** The scripts `verify` runs in each package, in order. */
const packageScripts = ['lint', 'typecheck', 'test', 'build'] as const;

/** The repo's own extra gates, run last at the root. */
const repoScript = 'verify:repo';

/** One package, as planning sees it. */
export interface PlanPackage {
  /** Directory relative to the repo root; `.` for the root. */
  dir: string;
  /** Its `scripts`. */
  scripts: Readonly<Record<string, string>>;
  /** Whether it is published (has the `library` kind), so gets the pack check. */
  publishable: boolean;
  /** Whether it is a template package, which `verify` leaves alone. */
  template: boolean;
}

/** What `verify` plans from. */
export interface PlanInput {
  /** The repo's shape. */
  shape: Shape;
  /** The root `package.json`'s scripts. */
  rootScripts: Readonly<Record<string, string>>;
  /** The packages, in build order: the root alone in the `root` shape. */
  packages: readonly PlanPackage[];
  /** CI mode: skip the pack check and the root `docs`, which CI runs in jobs of their own. */
  ci: boolean;
}

/** One step of a `verify` run. */
export type VerifyStep =
  | { kind: 'sync' }
  | { kind: 'script'; dir: string; script: string }
  | { kind: 'pack'; dirs: string[] };

/** A gate `verify` will not run, and why. */
export interface SkippedGate {
  /** The package directory; `.` for the root. */
  dir: string;
  /** The script, or `pack check`. */
  gate: string;
  /** Why it is skipped. */
  reason: string;
}

/** A planned `verify` run. */
export interface VerifyPlan {
  /** The steps, in order. */
  steps: VerifyStep[];
  /** The gates left out. */
  skipped: SkippedGate[];
}

const has = (scripts: Readonly<Record<string, string>>, name: string) =>
  Object.hasOwn(scripts, name);

/**
 * Plan a `verify` run.
 *
 * @param input - The repo's shape, scripts and packages, and the mode.
 * @returns The steps and the gates skipped.
 * @throws Error when a package other than the root has a `docs` script, or when the repo has no gate script at all.
 */
export const planVerify = ({
  shape,
  rootScripts: atRoot,
  packages,
  ci,
}: PlanInput): VerifyPlan => {
  const withDocs = packages.filter(
    (p) => p.dir !== '.' && !p.template && has(p.scripts, 'docs'),
  );
  if (withDocs.length > 0)
    throw new Error(
      `Docs are built only at the repo root; remove the docs script from ${withDocs.map((p) => p.dir).join(', ')}`,
    );
  const steps: VerifyStep[] = [{ kind: 'sync' }];
  const skipped: SkippedGate[] = [];
  const ran = new Set<string>();
  const gate = (
    dir: string,
    scripts: Readonly<Record<string, string>>,
    script: string,
  ) => {
    const key = `${dir}\0${script}`;
    if (ran.has(key)) return;
    ran.add(key);
    if (has(scripts, script)) steps.push({ kind: 'script', dir, script });
    else skipped.push({ dir, gate: script, reason: 'no script' });
  };
  for (const script of rootScripts)
    if (ci && script === 'docs')
      skipped.push({ dir: '.', gate: script, reason: "CI's Docs job runs it" });
    else gate('.', atRoot, script);
  const own = packages.filter((p) => !p.template);
  for (const p of packages.filter((p) => p.template))
    skipped.push({ dir: p.dir, gate: 'all', reason: 'template package' });
  for (const p of own)
    for (const script of packageScripts) gate(p.dir, p.scripts, script);
  if (!steps.some((s) => s.kind === 'script') && !has(atRoot, repoScript))
    throw new Error(
      `No gate scripts to run in this ${shape} repo: add ${[...new Set([...rootScripts, ...packageScripts])].join(', ')} or ${repoScript}`,
    );
  const publishable = own.filter((p) => p.publishable).map((p) => p.dir);
  if (publishable.length > 0)
    if (ci)
      skipped.push({
        dir: '.',
        gate: 'pack check',
        reason: "CI's Pack job runs it",
      });
    else steps.push({ kind: 'pack', dirs: publishable });
  gate('.', atRoot, repoScript);
  return { steps, skipped };
};
