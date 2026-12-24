import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { version } from '../../../package.json';
import { awaitPublished } from '../../release/awaitPublished.ts';
import { git, gitRepoOf } from '../../testing/gitRepo.ts';
import { writeFiles } from '../../testing/repoFiles.ts';
import { useTempRepos } from '../../testing/tempRepo.ts';
import { createProgram, type ProgramOptions } from './program.ts';

vi.mock('../../release/awaitPublished.ts', { spy: true });

const repo = useTempRepos();

const run = async (args: string[], cwd?: string, options?: ProgramOptions) => {
  let out = '';
  let err = '';
  if (cwd !== undefined) vi.spyOn(process, 'cwd').mockReturnValue(cwd);
  vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
    out += String(s);
    return true;
  });
  const program = createProgram(options)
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

  it('goes by the name and version an extender gives it', async () => {
    const acme = { name: 'acme-tools', version: '4.5.6' };
    expect((await run([], undefined, acme)).out).toMatch(/^Usage: acme-tools/);
    expect((await run(['--version'], undefined, acme)).out).toBe('4.5.6\n');
    const root = await repo({ 'package.json': { name: 'lib' } });
    expect((await run(['sync', '--check'], root, acme)).out).toContain(
      'differ; run acme-tools sync\n',
    );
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
    expect(out).toMatch(/file\(s\) differ; run repo-tools sync\n/);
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

  it('passes the changelog a config file', async () => {
    const root = await gitRepoOf(repo, {
      'package.json': { name: 'lib', repository: 'github:acme/lib' },
    });
    const { err } = await run(['changelog', '--config', 'mine.toml'], root);
    expect(err).toContain(`No git-cliff config at ${join(root, 'mine.toml')}`);
  });

  it('reports an error as a command error', async () => {
    const root = await repo({});
    const { err } = await run(['sync'], root);
    expect(err).toMatch(/^Cannot read .*package\.json\n$/);
  });

  it('plugin-version writes the package’s version into its plugin manifest', async () => {
    const root = await repo({
      'package.json': { name: 'plugin', version: '1.2.3' },
      'openclaw.plugin.json': { version: '1.0.0' },
    });
    await run(['plugin-version'], root);
    expect(await readFile(join(root, 'openclaw.plugin.json'), 'utf8')).toBe(
      '{"version":"1.2.3"}',
    );
    expect(process.exitCode).toBeUndefined();
  });

  it.each([
    ['^1.0.0', [], undefined, ''],
    ['^2.0.0', [], 1, 'dependencies has core ^2.0.0, which excludes 1.4.0'],
    ['^1.0.0', ['--requires', 'core'], undefined, ''],
    ['^1.0.0', ['--requires', 'core', 'x'], 1, 'x is required, but no'],
  ])(
    'check-siblings on a range of %s, with %j',
    async (range, args, code, message) => {
      const root = await gitRepoOf(repo, {
        'package.json': { private: true, workspaces: ['packages/*'] },
        'packages/core/package.json': { name: 'core', version: '1.4.0' },
        'packages/sdk/package.json': {
          name: 'sdk',
          version: '1.0.0',
          dependencies: { core: range },
        },
      });
      vi.spyOn(process, 'cwd').mockReturnValue(join(root, 'packages/sdk'));
      let printed = '';
      vi.spyOn(process.stderr, 'write').mockImplementation((s) => {
        printed += String(s);
        return true;
      });
      await run(['check-siblings', ...args]);
      expect(printed.startsWith(message)).toBe(true);
      expect(printed === '').toBe(message === '');
      expect(process.exitCode).toBe(code);
    },
  );

  it('check-siblings --fix raises a range, and reports what it cannot fix', async () => {
    const root = await gitRepoOf(repo, {
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/core/package.json': {
        name: 'core',
        version: '0.5.0',
        private: true,
      },
      'packages/sdk/package.json': {
        name: 'sdk',
        version: '1.0.0',
        devDependencies: { core: '^0.4.0' },
      },
    });
    let problems = '';
    vi.spyOn(process.stderr, 'write').mockImplementation((s) => {
      problems += String(s);
      return true;
    });
    const sdk = join(root, 'packages/sdk');
    const fixed = await run(['check-siblings', '--fix'], sdk);
    expect(fixed.out).toMatch(
      /^devDependencies: core \^0\.4\.0 -> \^0\.5\.0\n/,
    );
    expect(problems).toBe('');
    expect(process.exitCode).toBeUndefined();

    const again = await run(
      ['check-siblings', '--fix', '--requires', 'x'],
      sdk,
    );
    expect(again.out).toBe('No range to raise.\n');
    expect(problems).toMatch(/^x is required, but no/);
    expect(process.exitCode).toBeUndefined();
  });

  it('check-siblings --commit fixes and commits', async () => {
    const root = await gitRepoOf(repo, {
      '.gitignore': 'node_modules',
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/core/package.json': {
        name: 'core',
        version: '0.5.0',
        private: true,
      },
      'packages/sdk/package.json': {
        name: 'sdk',
        devDependencies: { core: '^0.4.0' },
      },
    });
    git(root, 'config', 'user.name', 't');
    git(root, 'config', 'user.email', 't@example.com');
    git(root, 'add', '.');
    git(root, 'commit', '-m', 'first');
    const sdk = join(root, 'packages/sdk');
    vi.spyOn(process, 'cwd').mockReturnValue(sdk);
    const { out } = await run(['check-siblings', '--commit'], sdk);
    expect(out).toBe('devDependencies: core ^0.4.0 -> ^0.5.0\n');
    // Fails when the tree has a change left.
    git(root, 'diff', '--quiet', 'HEAD');

    await writeFiles(sdk, {
      'package.json': { name: 'sdk', devDependencies: { core: '^0.3.0' } },
    });
    const stopped = await run(['check-siblings', '--fix', '--commit'], sdk);
    expect(stopped.out).toMatch(/already has a change/);
    expect(process.exitCode).toBeUndefined();
  });

  it('check-siblings --fix ends without a failure when a version does not appear', async () => {
    const core = { name: 'core', version: '0.5.0' };
    vi.mocked(awaitPublished).mockResolvedValueOnce([core]);
    const root = await gitRepoOf(repo, {
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/core/package.json': core,
      'packages/sdk/package.json': {
        name: 'sdk',
        version: '1.0.0',
        dependencies: { core: '^0.4.0' },
      },
    });
    const problems = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const { out, err } = await run(
      ['check-siblings', '--fix'],
      join(root, 'packages/sdk'),
    );
    expect(out).toMatch(
      /^npm doesn't show core 0\.5\.0\.\nNothing was changed/,
    );
    // The check would say to run the command that just ran.
    expect(problems).not.toHaveBeenCalled();
    expect(err).toBe('');
    expect(process.exitCode).toBeUndefined();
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
