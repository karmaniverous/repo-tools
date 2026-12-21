import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { syncRepo } from '../sync/syncRepo.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { describeStep } from './formatVerify.ts';
import { verifyRepo } from './verifyRepo.ts';

const repo = useTempRepos();

/** Add scripts the templates don't name, so `sync --check` stays clean. */
const addScripts = async (dir: string, scripts: Record<string, string>) => {
  const path = join(dir, 'package.json');
  const manifest = JSON.parse(await readFile(path, 'utf8')) as {
    scripts?: Record<string, string>;
  };
  manifest.scripts = { ...manifest.scripts, ...scripts };
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`);
};

/** A repo synced by `repo-tools`, so `sync --check` passes. */
const synced = async (files: RepoFiles) => {
  const root = await repo(files);
  await syncRepo({ root });
  return root;
};

/** Run verify with a recording script runner that fails `failing`. */
const run = async (root: string, ci = false, failing?: string) => {
  const lines: string[] = [];
  const report = await verifyRepo({
    root,
    ci,
    log: (l) => lines.push(l),
    runScript: (_dir, script) => script !== failing,
  });
  return {
    ok: report.ok,
    ran: report.ran.map(
      (r) => `${describeStep(r.step)}${r.ok ? '' : ' FAILED'}`,
    ),
    lines,
  };
};

const scripts = (...names: string[]) =>
  Object.fromEntries(names.map((n) => [n, `echo ${n}`]));

describe('verifyRepo', { timeout: 120_000 }, () => {
  it('runs every gate of a root-shape library once, in order, then passes', async () => {
    const root = await synced({
      'package.json': {
        name: 'lib',
        version: '1.0.0',
        type: 'module',
        files: ['dist'],
      },
      'dist/index.js': 'export {};\n',
    });
    await addScripts(root, scripts('build', 'verify:repo'));
    const { ok, ran, lines } = await run(root);
    expect(ran).toEqual([
      'repo-tools sync --check',
      'npm run format:check',
      'npm run lint',
      'npm run typecheck',
      'npm run knip',
      'npm run docs',
      'npm run test',
      'npm run build',
      'pack check: .',
      'npm run verify:repo',
    ]);
    expect(ok).toBe(true);
    expect(lines).toContain('pack check: lib: ok');
    expect(lines.at(-1)).toBe('\nverify: passed (10 steps)');
  });

  it('skips the pack check and docs with ci, saying so', async () => {
    const root = await synced({
      'package.json': { name: 'lib', version: '1.0.0' },
    });
    const { ok, ran, lines } = await run(root, true);
    expect(ok).toBe(true);
    expect(ran).not.toContain('npm run docs');
    expect(ran.some((r) => r.startsWith('pack check'))).toBe(false);
    expect(lines).toContain(
      "verify: skipped in root (CI's Docs job runs it): docs",
    );
    expect(lines).toContain(
      "verify: skipped in root (CI's Pack job runs it): pack check",
    );
  });

  it('stops at the first gate that fails', async () => {
    const root = await synced({
      'package.json': { name: 'lib', private: true },
    });
    const { ok, ran, lines } = await run(root, false, 'typecheck');
    expect(ok).toBe(false);
    expect(ran).toEqual([
      'repo-tools sync --check',
      'npm run format:check',
      'npm run lint',
      'npm run typecheck FAILED',
    ]);
    expect(lines.at(-1)).toBe(
      '\nverify: failed at npm run typecheck (3 steps passed before it)',
    );
  });

  it('stops when sync --check fails, printing its report', async () => {
    const root = await repo({
      'package.json': { name: 'lib', scripts: scripts('lint') },
    });
    const { ok, ran, lines } = await run(root);
    expect(ok).toBe(false);
    expect(ran).toEqual(['repo-tools sync --check FAILED']);
    expect(lines.join('\n')).toMatch(/file\(s\) differ; run repo-tools sync/);
  });

  it('runs a workspaces repo: root gates, packages in build order, then pack', async () => {
    const root = await synced({
      'package.json': {
        name: 'mono',
        private: true,
        workspaces: ['packages/*'],
      },
      'packages/app/package.json': {
        name: 'app',
        private: true,
        dependencies: { core: '1.0.0' },
        scripts: scripts('test'),
      },
      'packages/core/package.json': {
        name: 'core',
        version: '1.0.0',
        files: ['dist'],
        scripts: scripts('lint', 'build'),
      },
      'packages/core/dist/index.js': 'export {};\n',
    });
    const { ok, ran } = await run(root);
    expect(ok).toBe(true);
    expect(ran).toEqual([
      'repo-tools sync --check',
      'npm run format:check',
      'npm run lint',
      'npm run knip',
      'npm run docs',
      'npm run lint in packages/core',
      'npm run build in packages/core',
      'npm run test in packages/app',
      'pack check: packages/core',
    ]);
  });

  it('fails a workspaces repo whose package has its own docs script, before running anything', async () => {
    const root = await synced({
      'package.json': {
        name: 'mono',
        private: true,
        workspaces: ['packages/*'],
      },
      'packages/a/package.json': { name: 'a', scripts: scripts('docs') },
    });
    await expect(run(root)).rejects.toThrow(
      'Docs are built only at the repo root; remove the docs script from packages/a',
    );
  });
});
