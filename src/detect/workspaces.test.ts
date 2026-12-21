import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { resolveWorkspaceDirs } from './workspaces.ts';

const repo = useTempRepos();

/** Every directory holds a package.json except packages/nopkg. */
const fixture = {
  'package.json': {},
  '.dot/p/package.json': {},
  'apps/one/package.json': {},
  'packages/.hidden/package.json': {},
  'packages/a/package.json': {},
  'packages/b/package.json': {},
  'packages/b/a/package.json': {},
  'packages/b/a/c/package.json': {},
  'packages/x/package.json': {},
  'packages/x/node_modules/y/package.json': {},
  'packages/nopkg/readme.md': '',
};

describe('resolveWorkspaceDirs', () => {
  // Expected values are npm's own: @npmcli/map-workspaces (bundled with npm
  // 11.19.1) run on this fixture with each pattern list.
  it.each<[string[], string[]]>([
    [
      ['packages/*/**'],
      [
        'packages/a',
        'packages/b',
        'packages/b/a',
        'packages/b/a/c',
        'packages/x',
      ],
    ],
    [['packages/*/*/**'], ['packages/b/a', 'packages/b/a/c']],
    [['packages/b/**/**'], ['packages/b', 'packages/b/a', 'packages/b/a/c']],
    [['!', 'packages/a'], ['packages/a']],
    [['!/', 'packages/a'], ['packages/a']],
    [['packages/a//'], ['packages/a']],
    [['packages/**', '!packages/**'], []],
    [['packages/**', '!packages/*/**'], []],
    [['.dot/*', '!**'], []],
    [['packages/.hidden', '!packages/*'], []],
    [['packages/.hidden'], ['packages/.hidden']],
    [
      ['packages/*', 'packages/.*'],
      ['packages/.hidden', 'packages/a', 'packages/b', 'packages/x'],
    ],
    [['.'], ['.']],
    [['./'], []],
    [['packages/*'], ['packages/a', 'packages/b', 'packages/x']],
    [
      ['packages/*', '!packages/x'],
      ['packages/a', 'packages/b'],
    ],
    [
      ['packages/**', '!packages/b/**', 'packages/b/a'],
      [
        'packages/a',
        'packages/b',
        'packages/b/a',
        'packages/b/a/c',
        'packages/x',
      ],
    ],
    [
      ['!packages/b', 'packages/*'],
      ['packages/a', 'packages/x'],
    ],
    [
      ['packages/*', '!packages/b', 'packages/*'],
      ['packages/a', 'packages/x'],
    ],
    [
      ['packages/**', '!packages/b/**', 'packages/b/*'],
      [
        'packages/a',
        'packages/b',
        'packages/b/a',
        'packages/b/a/c',
        'packages/x',
      ],
    ],
    [['/packages/*'], ['packages/a', 'packages/b', 'packages/x']],
    [['./packages/*/'], ['packages/a', 'packages/b', 'packages/x']],
    [['packages\\*'], ['packages/a', 'packages/b', 'packages/x']],
    [['!!packages/*'], ['packages/a', 'packages/b', 'packages/x']],
    [
      ['packages/**'],
      [
        'packages/a',
        'packages/b',
        'packages/b/a',
        'packages/b/a/c',
        'packages/x',
      ],
    ],
    [
      ['packages/*', 'apps/*', '!apps/one'],
      ['packages/a', 'packages/b', 'packages/x'],
    ],
    [['packages/b'], ['packages/b']],
    [['packages/b/'], ['packages/b']],
    [
      ['packages/*', '!packages/b/'],
      ['packages/a', 'packages/x'],
    ],
    [['!packages/x'], []],
    [['packages/*/*'], ['packages/b/a']],
    [
      ['packages/**', '!packages/b'],
      ['packages/a', 'packages/b/a', 'packages/b/a/c', 'packages/x'],
    ],
    [
      ['packages/**', '!packages/b/**'],
      ['packages/a', 'packages/x'],
    ],
    [
      ['packages/**', '!packages/b/*'],
      ['packages/a', 'packages/b', 'packages/b/a/c', 'packages/x'],
    ],
    [
      ['packages/**', '!**/a'],
      ['packages/b', 'packages/b/a/c', 'packages/x'],
    ],
    [['packages/*', '!packages/{a,x}'], ['packages/b']],
    // These four pin the partial-match filter and the eager negation drop.
    [['packages/./a'], []],
    [['**', '!packages/**'], ['apps/one']],
    [['**', '!**/packages/**'], ['apps/one']],
    [['packages/*', '!packages/!(a)'], []],
  ])('%j resolves as npm resolves it', async (patterns, expected) => {
    const root = await repo(fixture);
    expect(await resolveWorkspaceDirs(root, patterns)).toEqual(expected);
  });

  // Deliberate divergences, as the module doc lists them: an emptied pattern
  // matches nothing (npm globs it as the file system root), and a surviving
  // `!.` excludes nothing.
  it.each<[string[], string[]]>([
    [
      ['./', 'packages/*'],
      ['packages/a', 'packages/b', 'packages/x'],
    ],
    [['/', 'packages/a'], ['packages/a']],
    // npm's glob 13 throws on a surviving negated '.'; glob 15 ignores it.
    [['.', '!.'], []],
    [['!.'], []],
  ])(
    '%j differs from npm as the module doc says',
    async (patterns, expected) => {
      const root = await repo(fixture);
      expect(await resolveWorkspaceDirs(root, patterns)).toEqual(expected);
    },
  );
});
