import type { CommentDisplayPart } from 'typedoc';
import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { addUnderTitle, formatReleases, readReleases } from './releases.ts';

const repo = useTempRepos();

const text = (value: string): CommentDisplayPart => ({
  kind: 'text',
  text: value,
});

describe('readReleases', () => {
  it('links each published workspace package to its own tag, and skips private ones', async () => {
    const root = await repo({
      'package.json': {
        private: true,
        workspaces: ['packages/*'],
        repository: 'github:acme/widget',
      },
      'packages/core/package.json': { name: '@acme/core', version: '1.2.0' },
      'packages/sdk/package.json': { name: '@acme/sdk', version: '0.0.0' },
      'packages/web/package.json': { name: 'web', private: true },
    });
    expect(await readReleases(root)).toEqual([
      {
        name: '@acme/core',
        version: '1.2.0',
        url: 'https://github.com/acme/widget/releases/tag/core/1.2.0',
      },
      { name: '@acme/sdk', version: '0.0.0' },
    ]);
  });

  it('links a single package to its x.y.z tag, or nowhere without a repository', async () => {
    const manifest = { name: 'w', version: '1.0.0' };
    const linked = await repo({
      'package.json': { ...manifest, repository: 'github:acme/widget' },
    });
    expect((await readReleases(linked))[0].url).toBe(
      'https://github.com/acme/widget/releases/tag/1.0.0',
    );
    expect(
      await readReleases(await repo({ 'package.json': manifest })),
    ).toEqual([manifest]);
  });
});

describe('formatReleases', () => {
  const released = { name: 'a', version: '1.0.0', url: 'https://x/1.0.0' };

  it.each([
    ['nothing', [], ''],
    ['a line', [released], '**Current release:** [1.0.0](https://x/1.0.0)'],
    [
      'a version alone',
      [{ name: 'a', version: '1.0.0' }],
      '**Current release:** 1.0.0',
    ],
    [
      'a table',
      [released, { name: 'b', version: '0.0.0' }],
      '| Package | Current release |\n| --- | --- |\n| [a](https://www.npmjs.com/package/a) | [1.0.0](https://x/1.0.0) |\n| [b](https://www.npmjs.com/package/b) | not released yet |',
    ],
  ])('writes %s', (_name, releases, expected) => {
    expect(formatReleases(releases)).toBe(expected);
  });
});

describe('addUnderTitle', () => {
  it('goes between the title and what follows it', () => {
    const link = { kind: 'code', text: '`x`' } as const;
    expect(addUnderTitle([text('# T\n\nBody '), link], 'NEW')).toEqual([
      text('# T\n\nNEW\n\n\nBody '),
      link,
    ]);
  });

  it('leaves the page alone when there is nothing to add', () => {
    expect(addUnderTitle([], '')).toEqual([]);
  });

  it.each([
    ['no home page', []],
    ['one with no title', [text('Body\n# Later\n')]],
    [
      'one that opens with something else',
      [{ kind: 'code', text: '`x`' } as const],
    ],
  ])('goes first with %s', (_name, readme) => {
    expect(addUnderTitle(readme, 'NEW')).toEqual([text('NEW\n\n'), ...readme]);
  });
});
