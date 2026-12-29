import { execFileSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import { git, gitRepoOf } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { checkGenerated } from './checkGenerated.ts';

const tempRepo = useTempRepos();

/** A repo whose `generate` copies `source.txt` to `out.txt` and to an ignored file. */
const generatingRepo = (files: Record<string, string>) =>
  gitRepoOf(tempRepo, {
    'package.json': { scripts: { generate: 'node generate.mjs' } },
    'generate.mjs': `import { copyFileSync } from 'node:fs';
for (const to of ['out.txt', 'ignored.txt']) copyFileSync('source.txt', to);`,
    '.gitignore': 'ignored.txt\n',
    'source.txt': 'new\n',
    ...files,
  });

describe('checkGenerated', () => {
  it.each([
    ['is behind its source', { 'out.txt': 'old\n' }],
    ['is not there yet', {}],
  ])('names a file that %s', async (_, files: Record<string, string>) => {
    const root = await generatingRepo(files);
    git(root, 'add', '--all');
    expect(await checkGenerated(root)).toEqual(['out.txt']);
  });

  it('accepts current files that are not committed, and stages nothing', async () => {
    const root = await generatingRepo({ 'out.txt': 'new\n' });
    expect(await checkGenerated(root)).toEqual([]);
    expect(
      execFileSync('git', ['diff', '--cached', '--name-only'], {
        cwd: root,
        encoding: 'utf8',
      }),
    ).toBe('');
  });
});
