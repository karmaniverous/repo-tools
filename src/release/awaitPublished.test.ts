import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { awaitPublished } from './awaitPublished.ts';

const repo = useTempRepos();

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** An npm that logs what it is asked for, and shows `late` from its third call on, `other` always and `never` never. */
const npm = `
const { appendFileSync, readFileSync } = require('node:fs');
const [name] = process.argv[3].split('@');
appendFileSync('calls', name + ' ');
const calls = readFileSync('calls', 'utf8').split(' ').filter((n) => n === name);
if (name === 'never' || (name === 'late' && calls.length < 3)) {
  console.log(JSON.stringify({ error: { code: 'E404', summary: '' } }));
  process.exitCode = 1;
}
`;

const setUp = async (...names: string[]) => {
  const dir = await repo({ 'npm-cli.js': npm });
  vi.stubEnv('npm_execpath', join(dir, 'npm-cli.js'));
  let out = '';
  return {
    dir,
    versions: names.map((name) => ({ name, version: '1.1.0' })),
    write: (text: string) => {
      out += text;
    },
    out: () => out,
    calls: async () => (await readFile(join(dir, 'calls'), 'utf8')).trim(),
  };
};

describe('awaitPublished', () => {
  it('says nothing when every version is there', async () => {
    const { dir, versions, write, out } = await setUp('other');
    expect(await awaitPublished(versions, dir, { write })).toEqual([]);
    expect(out()).toBe('');
  });

  it('asks again, only for what was missing, until it is there', async () => {
    const { dir, versions, write, out, calls } = await setUp('other', 'late');
    const options = { write, interval: 1, tries: 40 };
    expect(await awaitPublished(versions, dir, options)).toEqual([]);
    expect(await calls()).toBe('other late late late');
    expect(out()).toMatch(
      /^npm doesn't show late 1\.1\.0 yet\..*\n.*up to 1 min\..*Ctrl\+C\.\n\.\.\n$/,
    );
  });

  it('returns what is still missing when the tries run out', async () => {
    const { dir, versions, calls } = await setUp('late', 'never');
    let out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      out += String(s);
      return true;
    });
    const options = { interval: 1, tries: 2 };
    expect(await awaitPublished(versions, dir, options)).toEqual([versions[1]]);
    expect(await calls()).toBe('late never late never late never');
    expect(out).toMatch(/show late 1\.1\.0, never 1\.1\.0 yet\.[^]*\n\.\.\n$/);
  });

  it('ends without a failure on Ctrl+C, and only while it waits', async () => {
    const { dir, versions, write, out } = await setUp('late');
    const before = process.listeners('SIGINT');
    const exit = vi
      .spyOn(process, 'exit')
      .mockImplementation(vi.fn<typeof process.exit>());
    const wait = awaitPublished(versions, dir, { write, interval: 1 });
    const [stop] = process
      .listeners('SIGINT')
      .filter((listener) => !before.includes(listener));
    stop('SIGINT');
    expect(out()).toMatch(/Ctrl\+C\.\n\nStopped\. Nothing was changed\.\n$/);
    expect(exit).toHaveBeenCalledWith(0);
    await wait;
    expect(process.listeners('SIGINT')).toEqual(before);
  });

  // Node can't send a Ctrl+C to one process on Windows.
  it.skipIf(process.platform === 'win32')(
    'hears a Ctrl+C that comes while npm runs, though npm then finds the version',
    async () => {
      const dir = await repo({
        'npm-cli.js': "process.kill(process.ppid, 'SIGINT');",
        'run.mjs': `
          import { awaitPublished } from ${JSON.stringify(join(import.meta.dirname, 'awaitPublished.ts'))};
          import { readFile } from 'node:fs/promises';
          // The caller has just read a file, which decides when Node hears it.
          await readFile('run.mjs');
          await awaitPublished([{ name: 'core', version: '1.1.0' }], '.');
          console.log('went on');
        `,
      });
      const { status, stdout } = spawnSync(process.execPath, ['run.mjs'], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, npm_execpath: join(dir, 'npm-cli.js') },
      });
      expect(stdout).toBe('\nStopped. Nothing was changed.\n');
      expect(status).toBe(0);
    },
  );

  it('waits 15 seconds between tries, for about 10 minutes', async () => {
    const { dir, versions, write, out, calls } = await setUp('late');
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const wait = awaitPublished(versions, dir, { write });
      expect(out()).toContain('up to 10 min');
      await vi.advanceTimersByTimeAsync(14_999);
      expect(await calls()).toBe('late');
      await vi.advanceTimersByTimeAsync(15_001);
      expect(await wait).toEqual([]);
      expect(await calls()).toBe('late late late');
    } finally {
      vi.useRealTimers();
    }
  });
});
