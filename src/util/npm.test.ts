import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import {
  npmCli,
  npmCliCandidates,
  npmInherit,
  npmOutput,
  npmRunScript,
} from './npm.ts';

const repo = useTempRepos();

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('npmCliCandidates', () => {
  const node = join('/opt', 'node', 'bin', 'node');
  const beside = join(
    '/opt',
    'node',
    'bin',
    'node_modules',
    'npm',
    'bin',
    'npm-cli.js',
  );
  const prefix = join(
    '/opt',
    'node',
    'bin',
    '..',
    'lib',
    'node_modules',
    'npm',
    'bin',
    'npm-cli.js',
  );

  it('trusts npm_execpath first when it is npm-cli.js', () => {
    expect(npmCliCandidates(node, '/x/npm-cli.js')).toEqual([
      '/x/npm-cli.js',
      beside,
      prefix,
    ]);
  });

  it('ignores npm_execpath when it is something else (npx, yarn) or unset', () => {
    expect(npmCliCandidates(node, '/x/yarn.js')).toEqual([beside, prefix]);
    expect(npmCliCandidates(node, undefined)).toEqual([beside, prefix]);
  });
});

describe('npm', () => {
  it('finds npm without npm_execpath, beside this Node', () => {
    vi.stubEnv('npm_execpath', '');
    expect(npmCli()).toMatch(/npm-cli\.js$/);
  });

  it('fails clearly when no npm can be found', () => {
    vi.stubEnv('npm_execpath', '');
    const spy = vi
      .spyOn(process, 'execPath', 'get')
      .mockReturnValue(join('/nowhere', 'node'));
    expect(() => npmCli()).toThrow(
      /^Cannot find npm: run repo-tools through npm/,
    );
    spy.mockRestore();
  });

  it('runs npm, returning its output or its exit status', () => {
    expect(npmOutput(['--version'], process.cwd()).trim()).toMatch(/^\d+\.\d+/);
    expect(
      npmInherit(['run', 'no-such-script', '--silent'], process.cwd()),
    ).toBe(false);
  });

  it('runs a script in a package directory, reporting whether it passed', async () => {
    const root = await repo({
      'package.json': {
        scripts: {
          pass: 'node -e "process.exit(0)"',
          fail: 'node -e "process.exit(3)"',
        },
      },
    });
    expect(npmRunScript(root, 'pass')).toBe(true);
    expect(npmRunScript(root, 'fail')).toBe(false);
  });
});
