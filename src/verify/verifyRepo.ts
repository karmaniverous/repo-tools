/**
 * `repo-tools verify`: detects the repo, plans its gates and runs them in
 * order, stopping at the first that fails. Reads `package.json` files and
 * spawns npm for each gate script and the pack check.
 *
 * @module
 */
import { join } from 'node:path';

import { detectRepo } from '../detect/detectRepo.ts';
import { isPublished } from '../detect/kinds.ts';
import { readManifest } from '../detect/manifest.ts';
import { packCheck } from '../pack/packCheck.ts';
import type { ExtensionInput } from '../sync/extension.ts';
import { formatSync } from '../sync/formatSync.ts';
import { syncRepo } from '../sync/syncRepo.ts';
import { npmRunScript } from '../util/npm.ts';
import { buildOrder } from './buildOrder.ts';
import { describeStep, formatOutcome, formatSkipped } from './formatVerify.ts';
import { type PlanPackage, planVerify, type VerifyStep } from './plan.ts';

const writeLine = (line: string) => {
  process.stdout.write(`${line}\n`);
};

/** Options for {@link verifyRepo}. */
export interface VerifyOptions {
  /** The repo root; defaults to the current directory. */
  root?: string;
  /** CI mode: skip the pack check and the root `docs`. */
  ci?: boolean;
  /** Extensions layered after `repo-tools`' own templates, for `sync --check`. */
  extensions?: readonly ExtensionInput[];
  /** Where progress lines go; defaults to stdout. */
  log?: (line: string) => void;
  /** Runs one npm script in a directory; defaults to `npm run`, its output passing through. */
  runScript?: (dir: string, script: string) => boolean;
}

/** The outcome of a `verify` run. */
export interface VerifyReport {
  /** Whether every step passed. */
  ok: boolean;
  /** The steps that ran, in order, each with whether it passed. */
  ran: { step: VerifyStep; ok: boolean }[];
}

const dependsOn = (m: Awaited<ReturnType<typeof readManifest>>) =>
  [
    m.dependencies,
    m.devDependencies,
    m.optionalDependencies,
    m.peerDependencies,
  ].flatMap((deps) => Object.keys(deps ?? {}));

/** The repo's packages in build order, with what planning needs. */
const orderedPackages = async (root: string) => {
  const detection = await detectRepo(root);
  const rootManifest = await readManifest(detection.root);
  const packages = await Promise.all(
    detection.packages.map(async (p) => {
      const manifest = await readManifest(join(detection.root, p.dir));
      return {
        dir: p.dir,
        name: p.name,
        dependsOn: dependsOn(manifest),
        scripts: manifest.scripts ?? {},
        publishable: isPublished(p),
        template: p.template,
      };
    }),
  );
  return {
    detection,
    rootScripts: rootManifest.scripts ?? {},
    packages: buildOrder(packages) satisfies PlanPackage[],
  };
};

/**
 * Verify a repo: `sync --check`, the root gates, each package's gates in
 * build order, the pack check, then `verify:repo`.
 *
 * @param options - Root, mode, extensions, logger and script runner.
 * @returns Which steps ran and whether all passed.
 * @throws Error when detection or planning fails (a package `docs` script, no gate scripts, a dependency cycle).
 */
export const verifyRepo = async ({
  root = '.',
  ci = false,
  extensions = [],
  log = writeLine,
  runScript = npmRunScript,
}: VerifyOptions = {}): Promise<VerifyReport> => {
  const { detection, rootScripts, packages } = await orderedPackages(root);
  const { steps, skipped } = planVerify({
    shape: detection.shape,
    rootScripts,
    packages,
    ci,
  });
  for (const line of formatSkipped(skipped)) log(line);
  const run = async (step: VerifyStep): Promise<boolean> => {
    switch (step.kind) {
      case 'sync': {
        const report = await syncRepo({
          root: detection.root,
          check: true,
          extensions,
        });
        log(formatSync(report, true));
        return report.ok;
      }
      case 'script':
        return runScript(join(detection.root, step.dir), step.script);
      case 'pack':
        return (
          await packCheck({ root: detection.root, dirs: step.dirs, log })
        ).every((r) => r.problems.length === 0);
    }
  };
  const ran: VerifyReport['ran'] = [];
  for (const step of steps) {
    log(`\nverify: ${describeStep(step)}`);
    const ok = await run(step);
    ran.push({ step, ok });
    if (!ok) break;
  }
  const failed = ran.find((r) => !r.ok)?.step;
  log(`\n${formatOutcome(ran.filter((r) => r.ok).length, failed)}`);
  return { ok: failed === undefined, ran };
};
