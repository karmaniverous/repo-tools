import { execFileSync, execSync } from 'node:child_process';
import { symlink } from 'node:fs/promises';
import { delimiter, join, resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { createReleaseItConfig } from './releaseIt.ts';

const tempRepo = useTempRepos();

const repository = 'git+https://github.com/acme/widget.git';

/** A temp git repo of `files`. */
const gitRepo = async (files: RepoFiles): Promise<string> => {
  const root = await tempRepo(files);
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  return root;
};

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
      /^npx git-cliff --config ".*\/cliff\.toml" --github-repo acme\/widget --tag-pattern "[^"]+" --unreleased --strip header$/,
    );
    expect(config.github).toMatchObject({
      release: true,
      releaseName: '${version}',
    });
    expect(config.hooks).toEqual({
      'after:init': ['npm run verify'],
      'after:bump': [
        expect.stringMatching(/--tag \$\{version\} -o CHANGELOG\.md$/),
        'git add CHANGELOG.md',
      ],
    });
    expect(config.npm).toEqual({ publish: true });
  });

  it('gives a release that follows prereleases the notes of them all', async () => {
    const cwd = await gitRepo({ 'package.json': { name: 'w', repository } });
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
        { cwd },
      );
    for (const [subject, tag] of [
      ['feat: one', '1.0.0-0'],
      ['feat: two', '1.0.0-1'],
    ] as const) {
      git('commit', '--quiet', '--allow-empty', '-m', subject);
      git('tag', tag);
    }
    const { github } = await createReleaseItConfig({ cwd });
    // As release-it runs it: the version filled in, through the shell.
    const command = (github?.releaseNotes as string)
      .replace('npx git-cliff', 'git-cliff --offline')
      .replace('${version}', '1.0.0');
    const notes = execSync(command, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${resolve('node_modules/.bin')}${delimiter}${process.env.PATH ?? ''}`,
      },
    });
    expect(notes).toMatch(/## \[1\.0\.0\][^]*One[^]*Two/);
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
      commitMessage: 'chore: release ${name}@${version}',
    });
    expect(config.git?.changelog).toContain(
      '--tag-pattern "^service/[0-9]+[.][0-9]+[.][0-9]+$" --repository "../.." --include-path "packages/service/**"',
    );
    expect(config.github?.releaseName).toBe('${name}@${version}');
    expect(config.hooks?.['after:init']).toEqual([
      'npm run verify --prefix "../.."',
    ]);
    expect(config.hooks?.['after:bump']).toEqual([
      expect.stringMatching(/--tag service\/\$\{version\} -o CHANGELOG\.md$/),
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
    expect(config.git?.changelog).toContain('--tag-pattern "^c[+][+]/[0-9]+');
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
  ])('refuses %j with %j', async (manifest, options, message) => {
    const cwd = await gitRepo({ 'package.json': manifest });
    await expect(createReleaseItConfig({ cwd, ...options })).rejects.toThrow(
      message,
    );
  });
});
