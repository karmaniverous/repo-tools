import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { registryToken, usePrivateRegistry } from '../testing/registry.ts';
import { writeFiles } from '../testing/repoFiles.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { npmCli, npmCliCandidates, npmHasVersion, npmOutput } from './npm.ts';

const repo = useTempRepos();
const serve = usePrivateRegistry();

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

  it('runs npm, returning its output', () => {
    expect(npmOutput(['--version'], process.cwd()).trim()).toMatch(/^\d+\.\d+/);
  });
});

describe('npmHasVersion', () => {
  const setUp = async (name: string) => {
    const dir = await repo({ 'package.json': '{}', 'x.tgz': 'x' });
    const host = await serve(join(dir, 'x.tgz'), name);
    return { dir, host, registry: `http://${host}/` };
  };

  it.each(['core', '@acme/core'])(
    'asks the registry given for %s over the one configured, signing in with the npm config there',
    async (name) => {
      const { dir, host, registry } = await setUp(name);
      await writeFiles(dir, {
        '.npmrc': `@acme:registry=http://127.0.0.1:1/\n//${host}/:_authToken=${registryToken}\n`,
      });
      const has = (version: string) =>
        npmHasVersion({ name, version, registry }, dir);
      expect(has('1.0.0')).toBe(true);
      expect(has('1.1.0')).toBe(false);
    },
  );

  it('asks the registry the npm config names when given none', async () => {
    const { dir, host, registry } = await setUp('core');
    await writeFiles(dir, {
      '.npmrc': `registry=${registry}\n//${host}/:_authToken=${registryToken}\n`,
    });
    expect(npmHasVersion({ name: 'core', version: '1.0.0' }, dir)).toBe(true);
  });

  it('fails, rather than say no, when the registry refuses the sign-in', async () => {
    const { dir, registry } = await setUp('core');
    expect(() =>
      npmHasVersion({ name: 'core', version: '1.0.0', registry }, dir),
    ).toThrow(new RegExp(`^Cannot ask ${registry} for core 1\\.0\\.0: .*401`));
  });

  it('says what npm printed when it is not JSON', async () => {
    const dir = await repo({
      'npm-cli.js': "console.error('npm broke'); process.exitCode = 7;",
    });
    vi.stubEnv('npm_execpath', join(dir, 'npm-cli.js'));
    expect(() =>
      npmHasVersion({ name: 'core', version: '1.0.0' }, dir),
    ).toThrow('Cannot ask npm for core 1.0.0: npm broke');
  });

  it('fails when npm cannot be started', () => {
    expect(() =>
      npmHasVersion({ name: 'core', version: '1.0.0' }, '/nowhere/at/all'),
    ).toThrow('ENOENT');
  });
});
