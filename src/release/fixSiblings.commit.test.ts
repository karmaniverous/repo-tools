import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { git } from '../testing/gitRepo.ts';
import { writeFiles } from '../testing/repoFiles.ts';
import { useSiblingRepos } from '../testing/siblingRepo.ts';
import { awaitPublished } from './awaitPublished.ts';
import { commitFix, fixSiblings, formatFix } from './fixSiblings.ts';

vi.mock('./awaitPublished.ts', { spy: true });

afterEach(() => {
  vi.unstubAllEnvs();
});

const setUp = useSiblingRepos();

/** A repo with all of it committed, and what git says of it. */
const committed = async () => {
  const made = await setUp(
    { version: '1.0.0' },
    { dependencies: { core: '^0.9.0' } },
  );
  const { root } = made;
  await writeFiles(root, { '.gitignore': 'node_modules\n' });
  // The commit is made as whoever the repo says.
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'add', '.');
  git(root, 'commit', '-m', 'first');
  const ask = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  return { ...made, ask };
};

describe('fixSiblings in a repo with all of it committed', () => {
  it('commits the two files, and nothing else that is staged', async () => {
    const { root, dir, ask } = await committed();
    await writeFiles(root, { 'mine.txt': 'x' });
    git(root, 'add', 'mine.txt');
    const fix = await fixSiblings(dir, { commit: true });
    expect(formatFix(fix, true)).toBe('dependencies: core ^0.9.0 -> ^1.0.0');
    commitFix(fix, dir);
    expect(ask('log', '-1', '--format=%s')).toBe(
      'chore(deps): take core 1.0.0',
    );
    expect(ask('show', '--name-only', '--format=')).toBe(
      'package-lock.json\npackages/sdk/package.json',
    );
    expect(ask('status', '--porcelain')).toBe('A  mine.txt');
  });

  it.each(['package-lock.json', 'packages/sdk/package.json'])(
    'will not commit a change that %s already had',
    async (file) => {
      const { root, dir, ask } = await committed();
      const mine = `${await readFile(join(root, file), 'utf8')}\n`;
      await writeFiles(root, { [file]: mine });
      vi.mocked(awaitPublished).mockClear();
      const fix = await fixSiblings(dir, { commit: true });
      // It says so at once, not after a wait.
      expect(awaitPublished).not.toHaveBeenCalled();
      expect(formatFix(fix, true)).toMatch(
        /already has a change .*--commit\.$/,
      );
      expect(await readFile(join(root, file), 'utf8')).toBe(mine);
      expect(ask('status', '--porcelain')).toBe(`M ${file}`);
      // Without the commit there is nothing to mix it with.
      expect((await fixSiblings(dir)).raised).toHaveLength(1);
    },
  );

  it.each([true, false])(
    'keeps an edit made while it waited, with commit %s',
    async (commit) => {
      const { dir, read } = await committed();
      const edited = JSON.stringify({
        ...(JSON.parse(await read('package.json')) as object),
        version: '1.0.1',
      });
      vi.mocked(awaitPublished).mockImplementationOnce(async () => {
        await writeFiles(dir, { 'package.json': edited });
        return [];
      });
      const { raised, stopped } = await fixSiblings(dir, { commit });
      expect(raised).toHaveLength(commit ? 0 : 1);
      expect(stopped === undefined).toBe(!commit);
      expect(JSON.parse(await read('package.json'))).toMatchObject({
        version: '1.0.1',
        dependencies: { core: commit ? '^0.9.0' : '^1.0.0' },
      });
    },
  );

  it('leaves a range that was changed while it waited', async () => {
    const { dir, read } = await committed();
    vi.mocked(awaitPublished).mockImplementationOnce(async () => {
      await writeFiles(dir, { 'package.json': '{"name":"sdk"}' });
      return [];
    });
    const fix = await fixSiblings(dir);
    expect(formatFix(fix)).toBe('No range to raise.');
    expect(await read('package.json')).toBe('{"name":"sdk"}');
  });

  it('says so when git does not commit, and commits nothing when there is nothing', async () => {
    const { root, dir, ask } = await committed();
    const fix = await fixSiblings(dir, { commit: true });
    git(root, 'config', 'user.useConfigOnly', 'true');
    git(root, 'config', '--unset', 'user.email');
    vi.stubEnv('GIT_AUTHOR_EMAIL', undefined);
    vi.stubEnv('GIT_COMMITTER_EMAIL', undefined);
    vi.stubEnv('EMAIL', undefined);
    vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'none'));
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
    expect(() => {
      commitFix(fix, dir);
    }).toThrow(
      /^The ranges are raised, but git did not commit them\..*\n {2}git add package\.json .*\n {2}git commit -m /,
    );
    commitFix({ raised: [], files: [] }, dir);
    expect(ask('log', '--format=%s')).toBe('first');
  });
});
