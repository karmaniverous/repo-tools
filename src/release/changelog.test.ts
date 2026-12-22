import { readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { git, gitRepoOf } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { writeChangelog } from './changelog.ts';

const tempRepo = useTempRepos();
const repository = 'https://github.com/acme/widget';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('writeChangelog', () => {
  it('covers one workspace package, a section per tag, prereleases included', async () => {
    const root = await gitRepoOf(tempRepo, {
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/core/package.json': { name: '@acme/core', repository },
    });
    const commit = async (subject: string, path: string) => {
      await writeFile(join(root, path), subject);
      git(root, 'add', '-A');
      git(root, 'commit', '--quiet', '-m', subject);
    };
    await commit('feat(api): one', 'packages/core/a');
    git(root, 'tag', 'core/1.0.0-0');
    await commit('feat: elsewhere', 'other');
    await commit('[227] fix(api): two', 'packages/core/b');
    git(root, 'tag', 'core/1.0.0');
    git(root, 'tag', 'other/9.0.0');

    // npx runs this repo's git-cliff, kept off the network.
    await symlink(
      resolve('node_modules'),
      join(root, 'node_modules'),
      'junction',
    );
    vi.stubEnv('GIT_CLIFF_OFFLINE', 'true');
    await writeChangelog(join(root, 'packages/core'));

    const text = await readFile(
      join(root, 'packages/core/CHANGELOG.md'),
      'utf8',
    );
    const date = String.raw`\d{4}-\d\d-\d\d`;
    expect(text).toMatch(
      new RegExp(
        String.raw`## \[1\.0\.0\] - ${date}\n\n### 🐛 Bug Fixes\n\n- \*\(api\)\* Two\n\n?## \[1\.0\.0-0\] - ${date}\n\n### 🚀 Features\n\n- \*\(api\)\* One`,
      ),
    );
    expect(text).not.toMatch(/elsewhere|227|9\.0\.0/i);
  });

  it('needs a GitHub repository to link to', async () => {
    const root = await gitRepoOf(tempRepo, { 'package.json': { name: 'w' } });
    await expect(writeChangelog(root)).rejects.toThrow(/no GitHub repository/);
  });
});
