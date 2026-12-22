import { describe, expect, it } from 'vitest';

import { detectRepo } from '../detect/detectRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { releaseConfigProblems } from './releaseConfig.ts';

const repo = useTempRepos();

describe('releaseConfigProblems', () => {
  it('names each published package that does not release through the shared preset', async () => {
    const root = await repo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/a/package.json': { name: 'a' },
      'packages/a/.release-it.ts': 'export default createReleaseItConfig();',
      'packages/b/package.json': { name: 'b', 'release-it': {} },
      'packages/c/package.json': { name: 'c' },
      'packages/c/.release-it.ts': 'export default {};',
      'packages/d/package.json': { name: 'd', private: true },
    });
    expect(await releaseConfigProblems(await detectRepo(root))).toEqual([
      'packages/b/.release-it.ts must export the shared createReleaseItConfig()',
      'packages/b/package.json still has a release-it key; move what it adds to .release-it.ts',
      'packages/c/.release-it.ts must export the shared createReleaseItConfig()',
    ]);
  });

  const own =
    'package.json has a changelog script of its own; delete it, and sync writes the one releases need';

  it.each([
    ['git-cliff -o CHANGELOG.md', [own]],
    ['repo-tools changelogs', [own]],
    ['repo-tools changelog', []],
    ['repo-tools changelog --github-repo o/r', []],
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
});
