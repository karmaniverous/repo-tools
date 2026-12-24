import { symlink } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { git, gitRepoOf } from '../testing/gitRepo.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { createReleaseItConfig } from './releaseIt.ts';

const tempRepo = useTempRepos();

const repository = 'git+https://github.com/acme/widget.git';

/** A temp git repo of `files`. */
const gitRepo = (files: RepoFiles) => gitRepoOf(tempRepo, files);

describe('createReleaseItConfig', () => {
  it('tags x.y.z from main in a single-package repo, and publishes a library', async () => {
    const cwd = await gitRepo({ 'package.json': { name: 'w', repository } });
    const config = await createReleaseItConfig({ cwd });
    expect(config.git).toMatchObject({
      tagName: '${version}',
      tagMatch: '[0-9]*.[0-9]*.[0-9]*',
      requireBranch: 'main',
      commitMessage: 'chore: release v${version}',
    });
    expect(config.git?.changelog).toMatch(
      /^npx git-cliff --config ".*\/cliff\.toml" --github-repo acme\/widget --tag-pattern "[^"]+" --ignore-tags "[^"]+" --strip header$/,
    );
    expect(config.github).toMatchObject({
      release: true,
      releaseName: "${name.split('/').pop()}@${version}",
    });
    expect(config.hooks).toEqual({
      'after:init': ['npm run --no-workspaces verify'],
      'after:bump': [
        'npm run --no-workspaces changelog -- --tag ${version}',
        'git add CHANGELOG.md',
      ],
      'after:release': [
        'git switch -c release/${version}',
        'git push -u origin release/${version}',
        'git switch ${branchName}',
      ],
    });
    expect(config.npm).toEqual({ publish: true });
  });

  it('builds again after the bump when a published package has a build', async () => {
    const files = (manifest: object) => ({
      'package.json': {
        name: 'w',
        repository,
        scripts: { build: 'rollup' },
        ...manifest,
      },
    });
    const bump = async (manifest: object) =>
      (await createReleaseItConfig({ cwd: await gitRepo(files(manifest)) }))
        .hooks?.['after:bump'];
    expect(await bump({})).toEqual([
      'npm run --no-workspaces build',
      'npm run --no-workspaces changelog -- --tag ${version}',
      'git add CHANGELOG.md',
    ]);
    expect(await bump({ private: true })).not.toContain(
      'npm run --no-workspaces build',
    );
  });

  it('writes the version where a plugin manifest and afterBump carry it, before the build', async () => {
    const cwd = await gitRepo({
      'package.json': { name: 'w', repository, scripts: { build: 'rollup' } },
      'openclaw.plugin.json': { version: '1.0.0' },
    });
    const config = await createReleaseItConfig({
      cwd,
      afterBump: ['npm run openapi'],
    });
    expect(config.hooks?.['after:bump']).toEqual([
      'npx --no repo-tools plugin-version',
      'npm run openapi',
      'npm run --no-workspaces build',
      'npm run --no-workspaces changelog -- --tag ${version}',
      'git add CHANGELOG.md',
    ]);
  });

  it('covers everything since the previous regular release, prereleases included', async () => {
    const cwd = await gitRepo({ 'package.json': { name: 'w', repository } });
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '--quiet', '-m', 'feat: one');
    for (const tag of ['1.0.0', '1.1.0-0']) git(cwd, 'tag', tag);
    const { git: section, github } = await createReleaseItConfig({ cwd });
    expect(section?.changelog).toMatch(/ "1\.0\.0\.\.HEAD" --strip header$/);
    expect(github?.releaseNotes).toBe(
      `${String(section?.changelog)} --tag \${version}`,
    );
  });

  it('reads the package in the current directory by default', async () => {
    const cwd = await gitRepo({ 'package.json': { name: 'w', repository } });
    vi.spyOn(process, 'cwd').mockReturnValue(cwd);
    try {
      expect((await createReleaseItConfig()).npm).toEqual({ publish: true });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('sees a repo root reached through another spelling of its path as the root', async () => {
    const real = await gitRepo({ 'package.json': { name: 'w', repository } });
    const linked = await tempRepo({});
    const cwd = join(linked, 'repo');
    // A junction on Windows, which needs no privileges; a symlink elsewhere.
    await symlink(real, cwd, 'junction');
    expect((await createReleaseItConfig({ cwd })).git).toMatchObject({
      tagName: '${version}',
    });
  });

  it('does not publish a private package', async () => {
    const cwd = await gitRepo({
      'package.json': { name: 'w', private: true, repository },
    });
    expect((await createReleaseItConfig({ cwd })).npm).toEqual({
      publish: false,
    });
  });

  it('publishes by the kinds given, not detected', async () => {
    const cwd = await gitRepo({ 'package.json': { name: 'w', repository } });
    expect(
      (await createReleaseItConfig({ cwd, kinds: ['service'] })).npm,
    ).toEqual({ publish: false });
  });

  it('tags <folder>/x.y.z in a workspace package, over its own folder', async () => {
    const root = await gitRepo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/service/package.json': {
        name: 'svc',
        private: true,
        repository,
      },
    });
    const config = await createReleaseItConfig({
      cwd: join(root, 'packages/service'),
      branch: 'dev',
    });
    expect(config.git).toMatchObject({
      tagName: 'service/${version}',
      tagMatch: 'service/[0-9]*.[0-9]*.[0-9]*',
      requireBranch: 'dev',
      commitMessage: 'chore: release ${name} v${version}',
    });
    expect(config.git?.changelog).toContain(
      '--repository "../.." --include-path "packages/service/**"',
    );
    expect(config.github?.releaseName).toBe(
      "${name.split('/').pop()}@${version}",
    );
    expect(config.hooks?.['after:release']).toEqual([
      'git switch -c release/service/${version}',
      'git push -u origin release/service/${version}',
      'git switch ${branchName}',
    ]);
    expect(config.hooks?.['after:init']).toEqual([
      'npx --no repo-tools check-siblings',
      'npm run --no-workspaces verify',
    ]);
    expect(config.hooks?.['after:bump']).toEqual([
      'npm run --no-workspaces changelog -- --tag service/${version}',
      'npm install --package-lock-only --ignore-scripts --prefix "../.."',
      'git add CHANGELOG.md "../../package-lock.json"',
    ]);
    expect(config.npm).toEqual({ publish: false });
  });

  it('matches the special characters of a folder name as they are', async () => {
    const root = await gitRepo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/c++/package.json': { name: 'c', repository },
    });
    const config = await createReleaseItConfig({
      cwd: join(root, 'packages/c++'),
    });
    expect(config.git?.changelog).toContain('--tag-pattern "^c[+][+]/[0-9]"');
  });

  it.each([
    ['github:acme/widget', 'acme/widget'],
    ['git@github.com:acme/widget.git', 'acme/widget'],
    [{ url: 'https://github.com/acme/widget' }, 'acme/widget'],
  ])('links git-cliff to the repository %j', async (repo, expected) => {
    const cwd = await gitRepo({ 'package.json': { repository: repo } });
    expect((await createReleaseItConfig({ cwd })).git?.changelog).toContain(
      `--github-repo ${expected} `,
    );
  });

  it('prefers the githubRepo given', async () => {
    const cwd = await gitRepo({ 'package.json': { name: 'w' } });
    const config = await createReleaseItConfig({ cwd, githubRepo: 'o/r' });
    expect(config.git?.changelog).toContain('--github-repo o/r ');
    expect(config.hooks?.['after:bump']).toContain(
      'npm run --no-workspaces changelog -- --tag ${version} --github-repo o/r',
    );
  });

  it('uses the changelog config given for the notes and the changelog', async () => {
    const root = await gitRepo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'mine.toml': '',
      'packages/core/package.json': { name: 'core', repository },
    });
    const cwd = join(root, 'packages/core');
    const config = await createReleaseItConfig({
      cwd,
      changelogConfig: '../../mine.toml',
    });
    const option = `--config "${join(root, 'mine.toml').replaceAll('\\', '/')}"`;
    expect(config.git?.changelog).toContain(`npx git-cliff ${option} `);
    expect(config.github?.releaseNotes).toContain(`npx git-cliff ${option} `);
    expect(config.hooks?.['after:bump']).toContain(
      `npm run --no-workspaces changelog -- --tag core/\${version} ${option}`,
    );
    await expect(
      createReleaseItConfig({ cwd, changelogConfig: 'mine.toml' }),
    ).rejects.toThrow(/^No git-cliff config at .*mine\.toml$/);
  });

  it('checks for the siblings given, in a repo with no workspaces too', async () => {
    const cwd = await gitRepo({ 'package.json': { name: 'w', repository } });
    const config = await createReleaseItConfig({
      cwd,
      siblings: ['@acme/core', 'sdk'],
    });
    expect(config.hooks?.['after:init']).toEqual([
      'npx --no repo-tools check-siblings --requires "@acme/core" "sdk"',
      'npm run --no-workspaces verify',
    ]);
  });

  it('merges the overrides over each section; a hook given replaces its own', async () => {
    const cwd = await gitRepo({ 'package.json': { name: 'w', repository } });
    const config = await createReleaseItConfig({
      cwd,
      overrides: {
        git: { requireCleanWorkingDir: false },
        github: { draft: true },
        npm: { publish: false },
        hooks: { 'after:init': ['npm test'] },
      },
    });
    expect(config.git).toMatchObject({
      requireBranch: 'main',
      requireCleanWorkingDir: false,
    });
    expect(config.github).toMatchObject({ release: true, draft: true });
    expect(config.npm).toEqual({ publish: false });
    expect(config.hooks?.['after:init']).toEqual(['npm test']);
    expect(config.hooks?.['after:bump']).toHaveLength(2);
  });

  it.each([
    [
      { repository: 'https://gitlab.com/acme/widget' },
      {},
      /no GitHub repository/,
    ],
    [{}, {}, /no GitHub repository/],
    [{ repository: 7 }, {}, /repository/],
    [{ repository }, { githubRepo: 'nope' }, /owner\/repo/],
    [{ repository }, { other: 1 }, /other/],
    [{ repository }, { overrides: { git: {}, gihub: {} } }, /gihub/],
    [{ repository }, { afterBump: [' '] }, /afterBump/],
    [{ repository }, { siblings: ['a" b'] }, /a package name/],
  ])('refuses %j with %j', async (manifest, options, message) => {
    const cwd = await gitRepo({ 'package.json': manifest });
    await expect(createReleaseItConfig({ cwd, ...options })).rejects.toThrow(
      message,
    );
  });
});
