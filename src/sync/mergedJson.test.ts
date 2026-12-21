import { describe, expect, it } from 'vitest';

import { mergeJson } from './mergedJson.ts';

describe('mergeJson', () => {
  it.each([
    ['takes the template’s scalar', 1, 2, 2],
    ['keeps the template’s value over a repo object', { a: 1 }, 'x', 'x'],
    [
      'uses the template when the repo has none',
      undefined,
      { a: [1] },
      { a: [1] },
    ],
    [
      'merges objects key by key, keeping the repo’s own keys',
      { a: 1, mine: true },
      { a: 2, b: 3 },
      { a: 2, b: 3, mine: true },
    ],
    [
      'puts the template’s array items first, then the repo’s others',
      ['mine', 'shared'],
      ['shared', 'theirs'],
      ['shared', 'theirs', 'mine'],
    ],
    [
      'compares array items deeply',
      [{ a: 1 }, { b: 2 }],
      [{ a: 1 }],
      [{ a: 1 }, { b: 2 }],
    ],
    ['replaces a repo scalar with a template array', 'x', [1], [1]],
    ['replaces a repo array with a template object', [1], { a: 1 }, { a: 1 }],
    [
      'merges nested objects',
      { o: { mine: 1, t: 0 } },
      { o: { t: 2 } },
      { o: { t: 2, mine: 1 } },
    ],
    [
      'ignores inherited names on the repo side',
      {},
      { constructor: { a: 1 } },
      { constructor: { a: 1 } },
    ],
  ])('%s', (_name, repo, template, expected) => {
    expect(mergeJson(repo, template)).toEqual(expected);
  });

  it('orders the template’s keys first, then the repo’s', () => {
    expect(
      Object.keys(mergeJson({ z: 1, a: 1 }, { m: 1, z: 2 }) as object),
    ).toEqual(['m', 'z', 'a']);
  });
});
