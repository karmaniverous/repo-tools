import { readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { git, gitRepoOf } from '../testing/gitRepo.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { planChangelog, writeChangelog } from './changelog.ts';

const tempRepo = useTempRepos();
const repository = 'https://github.com/acme/widget';

afterEach(() => {
  vi.unstubAllEnvs();
});

// Each git-cliff run starts through npx.
/** A git repo that runs this repo's git-cliff, kept off the network. */
const cliffRepo = async (files: RepoFiles) => {
  const root = await gitRepoOf(tempRepo, {
    // On Windows, git would add everything behind the link made below.
    '.gitignore': 'node_modules\n',
    ...files,
  });
  await symlink(
    resolve('node_modules'),
    join(root, 'node_modules'),
    'junction',
  );
  vi.stubEnv('GIT_CLIFF_OFFLINE', 'true');
  return root;
};

describe('writeChangelog', { timeout: 60_000 }, () => {
  it('covers one workspace package, a section per regular release with its prereleases folded in', async () => {
    const root = await cliffRepo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/core/package.json': { name: '@acme/core', repository },
    });
    const commit = async (subject: string, path: string) => {
      await writeFile(join(root, path), subject);
      git(root, 'add', '-A');
      git(root, 'commit', '--quiet', '-m', subject);
    };
    const release = async (version: string) => {
      await commit(
        `chore: release @acme/core v${version}`,
        'packages/core/version',
      );
      git(root, 'tag', `core/${version}`);
    };
    await commit('feat(api): one', 'packages/core/a');
    await release('1.0.0-0');
    await commit('feat: elsewhere', 'other');
    await commit('[227] fix(api): two', 'packages/core/b');
    await release('1.0.0');
    git(root, 'tag', 'other/9.0.0');
    await release('1.0.1');

    const cwd = join(root, 'packages/core');
    await writeChangelog({ cwd });

    const text = await readFile(
      join(root, 'packages/core/CHANGELOG.md'),
      'utf8',
    );
    const date = String.raw`\d{4}-\d\d-\d\d`;
    expect(text.slice(text.indexOf('## '))).toMatch(
      new RegExp(
        String.raw`^## \[1\.0\.1\] - ${date}\n\nNo changes to this package\.\n+## \[1\.0\.0\] - ${date}\n\n### 🚀 Features\n\n- \*\(api\)\* One\n\n?### 🐛 Bug Fixes\n\n- \*\(api\)\* Two\s*$`,
      ),
    );

    // A release in progress, before its own commit: with nothing new, then with something.
    await writeChangelog({ cwd, tag: 'core/1.0.2' });
    const empty = await readFile(join(cwd, 'CHANGELOG.md'), 'utf8');
    expect(empty).toMatch(
      new RegExp(
        String.raw`file\.\n+## \[1\.0\.2\] - ${date}\n\nNo changes to this package\.\n+## \[1\.0\.1\]`,
      ),
    );
    await commit(
      'fix!: three\n\nBREAKING CHANGE: see the guide.',
      'packages/core/c',
    );
    await commit('fix!: four', 'packages/core/f');
    await commit('chore: release-it config moved', 'packages/core/d');
    await commit('chore(deps): bump zod', 'packages/core/e');
    await writeChangelog({ cwd, tag: 'core/1.0.2', githubRepo: 'o/r' });
    expect(await readFile(join(cwd, 'CHANGELOG.md'), 'utf8')).toMatch(
      new RegExp(
        String.raw`file\.\n+## \[1\.0\.2\] - ${date}\n\n### 🐛 Bug Fixes\n\n- \[\*\*breaking\*\*\] Three\s+see the guide\.\s+- \[\*\*breaking\*\*\] Four\n\n?### ⚙️ Chores\n\n- Release-it config moved\n\n?### 📦 Dependencies\n\n- \*\(deps\)\* Bump zod\n+## \[1\.0\.1\]`,
      ),
    );
  });

  it('writes the format of the config given, an empty release included', async () => {
    const root = await cliffRepo({
      'package.json': { name: 'w', repository },
      'mine.toml': `[changelog]
body = """
Release {{ version }} after {{ previous.version }}
{% for commit in commits %}{% if commit.group != "release" %}* {{ commit.message }}{% endif %}
{% endfor %}"""
[git]
commit_parsers = [{ message = "^chore: release", group = "release" }, { message = ".*", group = "all" }]
`,
    });
    const options = { cwd: root, config: 'mine.toml' };
    const written = async (tag: string) => {
      await writeChangelog({ ...options, tag });
      return (await readFile(join(root, 'CHANGELOG.md'), 'utf8')).trim();
    };
    git(root, 'add', '-A');
    git(root, 'commit', '--quiet', '-m', 'feat: one');
    expect(await written('1.0.0')).toMatch(/^Release 1\.0\.0 after\s+\* one$/);
    git(root, 'tag', '1.0.0');
    expect(await written('1.0.1')).toMatch(
      /^Release 1\.0\.1 after 1\.0\.0\s+Release 1\.0\.0 after\s+\* one$/,
    );
    // Made, with nothing but its own commit, it is still there at the next one.
    git(
      root,
      'commit',
      '--quiet',
      '--allow-empty',
      '-m',
      'chore: release v1.0.1',
    );
    git(root, 'tag', '1.0.1');
    expect(await written('1.0.2')).toMatch(
      /^Release 1\.0\.2 after 1\.0\.1\s+Release 1\.0\.1 after 1\.0\.0\s+Release 1\.0\.0 after\s+\* one$/,
    );
    await expect(
      writeChangelog({ cwd: root, config: 'nope.toml' }),
    ).rejects.toThrow(/^No git-cliff config at .*nope\.toml$/);
  });

  it('finds no previous release in a repo with no commit yet', async () => {
    const root = await gitRepoOf(tempRepo, {
      'package.json': { name: 'w', repository },
    });
    expect((await planChangelog(root)).range).toBe('');
  });

  it('needs a GitHub repository to link to', async () => {
    const root = await gitRepoOf(tempRepo, { 'package.json': { name: 'w' } });
    await expect(writeChangelog({ cwd: root })).rejects.toThrow(
      /no GitHub repository/,
    );
  });
});
