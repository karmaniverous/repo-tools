import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { version } from '../../../package.json';
import { useTempRepos } from '../../testing/tempRepo.ts';
import { createProgram } from './program.ts';

const repo = useTempRepos();

const run = async (args: string[], cwd?: string) => {
  let out = '';
  let err = '';
  if (cwd !== undefined) vi.spyOn(process, 'cwd').mockReturnValue(cwd);
  vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
    out += String(s);
    return true;
  });
  const program = createProgram()
    .exitOverride()
    .configureOutput({
      writeOut: (s) => {
        out += s;
      },
      writeErr: (s) => {
        err += s;
      },
    });
  try {
    await program.parseAsync(args, { from: 'user' });
  } catch {
    // exitOverride throws after --version, --help and errors; the output is what matters.
  }
  return { out, err };
};

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe('repo-tools program', () => {
  it('prints its help when run with no command', async () => {
    expect((await run([])).out).toMatch(/^Usage: repo-tools/);
  });

  it('prints the package version', async () => {
    expect((await run(['--version'])).out.trim()).toBe(version);
  });

  it('syncs the repo in the current directory, printing detection and results', async () => {
    const root = await repo({ 'package.json': { name: 'lib' } });
    const { out } = await run(['sync'], root);
    expect(out).toMatch(/^shape: root\n {2}\. \(lib\): library\n\nfiles:\n/);
    expect(out).toMatch(/\n {2}created +CLAUDE\.md\n/);
    expect(out).toMatch(/sync: done\n$/);
    expect(await readFile(join(root, '.nvmrc'), 'utf8')).toBe('24\n');
    expect(process.exitCode).toBeUndefined();
  });

  it('fails sync --check when a file differs, writing nothing', async () => {
    const root = await repo({ 'package.json': { name: 'lib' } });
    const { out } = await run(['sync', '--check'], root);
    expect(out).toMatch(/\n {2}missing +CLAUDE\.md\n/);
    expect(out).toMatch(/file\(s\) differ; run repo-tools sync\n$/);
    expect(process.exitCode).toBe(1);
  });

  it('passes sync --check after a sync', async () => {
    const root = await repo({ 'package.json': { name: 'lib' } });
    await run(['sync'], root);
    const { out } = await run(['sync', '--check'], root);
    expect(out).toMatch(/every synced file is current\n$/);
    expect(process.exitCode).toBeUndefined();
  });

  it('runs changelog on the package in the current directory', async () => {
    const root = await repo({ 'package.json': { name: 'lib' } });
    const { err } = await run(['changelog'], root);
    expect(err).toContain(
      `${join(root, 'package.json')}: no GitHub repository`,
    );
  });

  it('reports an error as a command error', async () => {
    const root = await repo({});
    const { err } = await run(['sync'], root);
    expect(err).toMatch(/^Cannot read .*package\.json\n$/);
  });

  it('verify stops at a failing sync --check and fails; --ci names the jobs it leaves out', async () => {
    const root = await repo({
      'package.json': { name: 'lib', scripts: { lint: 'eslint .' } },
    });
    const { out } = await run(['verify', '--ci'], root);
    expect(out).toMatch(
      /^verify: skipped in root \(no script\): format:check, typecheck, knip, test, build, verify:repo\nverify: skipped in root \(CI's Docs job runs it\): docs\n/,
    );
    expect(out).toContain(
      "verify: skipped in root (CI's Pack job runs it): pack check\n",
    );
    expect(out).toMatch(
      /verify: failed at repo-tools sync --check \(0 steps passed before it\)\n$/,
    );
    expect(process.exitCode).toBe(1);
  });

  it('verify reports a planning error as a command error', async () => {
    const root = await repo({ 'package.json': { name: 'lib' } });
    const { err } = await run(['verify'], root);
    expect(err).toMatch(/^No gate scripts to run in this root repo: /);
  });

  it('pack-check passes with nothing published, and fails a package with an empty dist', async () => {
    const quiet = await repo({
      'package.json': { name: 'app', private: true },
    });
    expect((await run(['pack-check'], quiet)).out).toBe('');
    expect(process.exitCode).toBeUndefined();
    const broken = await repo({
      'package.json': {
        name: 'lib',
        version: '1.0.0',
        main: 'dist/index.js',
        files: ['dist'],
      },
    });
    const { out } = await run(['pack-check'], broken);
    expect(out).toBe(
      'pack check: lib: failed\n  dist is empty: build before the pack check\n',
    );
    expect(process.exitCode).toBe(1);
  });
});
