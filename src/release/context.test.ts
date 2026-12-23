import { describe, expect, it } from 'vitest';

import { withRelease } from './context.ts';

const previous = {
  version: '1.0.0',
  message: 'Release 1.0.0',
  commit_id: 'abc',
  commit_range: { from: 'a', to: 'b' },
  commits: [{ message: 'one' }],
  statistics: { commit_count: 1 },
  submodule_commits: { sub: [] },
  timestamp: 1,
  previous: null,
  github: { contributors: [{ username: 'x' }] },
  extra: null,
};

describe('withRelease', () => {
  it('adds a missing release first, with nothing of the one before it', () => {
    const now = Math.floor(Date.now() / 1000);
    const [added, ...rest] = JSON.parse(
      withRelease(JSON.stringify([previous]), '1.0.1'),
    ) as { timestamp: number }[];
    expect(rest).toEqual([previous]);
    expect(added.timestamp).toBeGreaterThanOrEqual(now);
    expect(added).toEqual({
      version: '1.0.1',
      message: null,
      commit_id: null,
      commit_range: null,
      commits: [],
      statistics: null,
      submodule_commits: {},
      timestamp: added.timestamp,
      previous,
      github: { contributors: [] },
      extra: null,
    });
  });

  it.each([
    ['one that has the release', [previous]],
    ['one with no release to follow', []],
  ])('leaves %s as it is', (_name, releases) => {
    const context = JSON.stringify(releases);
    expect(withRelease(context, '1.0.0')).toBe(context);
  });
});
