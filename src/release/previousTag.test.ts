import { describe, expect, it } from 'vitest';

import { git, gitRepoOf } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { prereleaseTags, previousRegularTag } from './previousTag.ts';

const repo = useTempRepos();

const tagged = async (...tags: string[]) => {
  const root = await gitRepoOf(repo, { a: '' });
  git(root, 'add', '-A');
  git(root, 'commit', '--quiet', '-m', 'one');
  for (const tag of tags) git(root, 'tag', tag);
  return root;
};

describe('prereleaseTags', () => {
  it.each([
    ['1.0.0-0', true],
    ['core/1.0.0-beta.1', true],
    ['1.0.0', false],
    ['my-pkg/1.0.0', false],
    ['1.0.0+build-1', false],
  ])('%s: %s', (tag, expected) => {
    expect(new RegExp(prereleaseTags).test(tag)).toBe(expected);
  });
});

describe('previousRegularTag', () => {
  it('takes the highest version of the package, not the last in the alphabet', async () => {
    const root = await tagged(
      ...['core/0.9.0', 'core/0.10.0', 'core/0.11.0-0', 'core/latest'],
      ...['core/1', 'core/v3.0.0', 'other/2.0.0', '3.0.0'],
    );
    expect(previousRegularTag(root, 'core/')).toBe('core/0.10.0');
    expect(previousRegularTag(root, '')).toBe('3.0.0');
    expect(previousRegularTag(root, 'none/')).toBeUndefined();
  });

  it('ignores a release on a branch that was not merged', async () => {
    const root = await tagged('1.0.0');
    git(root, 'switch', '--quiet', '-c', 'side');
    git(root, 'commit', '--quiet', '--allow-empty', '-m', 'two');
    git(root, 'tag', '2.0.0');
    git(root, 'switch', '--quiet', '-');
    expect(previousRegularTag(root, '')).toBe('1.0.0');
  });

  it('refuses a tag that would not survive a shell command', async () => {
    const root = await tagged('a$b/1.0.0');
    expect(() => previousRegularTag(root, 'a$b/')).toThrow(
      "Tag a$b/1.0.0 can't be used in a release command",
    );
  });
});
