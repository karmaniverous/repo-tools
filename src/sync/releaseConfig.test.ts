import { describe, expect, it } from 'vitest';

import { detectRepo } from '../detect/detectRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { releaseConfigProblems } from './releaseConfig.ts';

const repo = useTempRepos();

describe('releaseConfigProblems', () => {
  it('names each package that makes releases and does not release through the shared preset', async () => {
    const root = await repo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/a/package.json': { name: 'a' },
      'packages/a/.release-it.ts': 'export default createReleaseItConfig();',
      'packages/b/package.json': { name: 'b', 'release-it': {} },
      'packages/c/package.json': { name: 'c' },
      'packages/c/.release-it.ts': 'export default {};',
      'packages/d/package.json': { name: 'd', private: true },
      'packages/e/package.json': {
        name: 'e',
        private: true,
        scripts: { release: 'release-it', changelog: 'git-cliff' },
      },
      'packages/f/package.json': {
        name: 'f',
        private: true,
        scripts: { release: 'release-it' },
      },
      'packages/f/.release-it.ts': 'export default createReleaseItConfig();',
      'packages/t/package.json': { name: 't', scripts: { release: 'x' } },
      'packages/t/gitignore': '',
    });
    expect(await releaseConfigProblems(await detectRepo(root))).toEqual([
      'packages/b/.release-it.ts must export the shared createReleaseItConfig()',
      'packages/b/package.json still has a release-it key; move what it adds to .release-it.ts',
      'packages/c/.release-it.ts must export the shared createReleaseItConfig()',
      'packages/e/.release-it.ts must export the shared createReleaseItConfig()',
      'packages/e/package.json has a changelog script of its own; make it "repo-tools changelog", which releases need',
      'packages/f/package.json has a release script but no changelog script, which the release runs; add "changelog": "repo-tools changelog"',
    ]);
  });

  const own =
    'package.json has a changelog script of its own; delete it, and sync writes the one releases need';

  it.each([
    ['git-cliff -o CHANGELOG.md', [own]],
    ['repo-tools changelogs', [own]],
    ['repo-tools changelog', []],
    ['repo-tools changelog --github-repo o/r', []],
    ['repo-tools changelog --config mine.toml', []],
    ['tsx src/cli/repo-tools/index.ts changelog', []],
    [undefined, []],
  ])('with the changelog script %j: %j', async (changelog, problems) => {
    const root = await repo({
      'package.json': { name: 'lib', scripts: { changelog } },
      '.release-it.ts': 'export default createReleaseItConfig();\n',
    });
    const detection = await detectRepo(root);
    expect(await releaseConfigProblems(detection)).toEqual(problems);
    expect(await releaseConfigProblems(detection, true)).toEqual([]);
  });

  it('leaves the changelog script of a private repo that is one package to sync', async () => {
    const problems = async (changelog?: string) =>
      releaseConfigProblems(
        await detectRepo(
          await repo({
            'package.json': {
              private: true,
              scripts: { release: 'release-it', changelog },
            },
            '.release-it.ts': 'export default createReleaseItConfig();\n',
          }),
        ),
      );
    expect(await problems()).toEqual([]);
    expect(await problems('git-cliff')).toEqual([own]);
  });

  it('asks for the changelog script of a private root that is a workspace of its own', async () => {
    const root = await repo({
      'package.json': {
        name: 'r',
        private: true,
        workspaces: ['.'],
        scripts: { release: 'release-it' },
      },
      '.release-it.ts': 'export default createReleaseItConfig();\n',
    });
    expect(await releaseConfigProblems(await detectRepo(root))).toEqual([
      expect.stringMatching(
        /^package\.json has a release script but no changelog/,
      ),
    ]);
  });
});
