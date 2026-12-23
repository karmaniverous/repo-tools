import { describe, expect, it } from 'vitest';

import { callsItself } from './caller.ts';

const dest = '.github/workflows/ci.yml';
const calls = (content: string, repo: string | undefined) =>
  callsItself(
    {
      dest,
      ownership: 'whole',
      replacedBy: [],
      templates: [
        {
          layer: 0,
          replacesScripts: [],
          folder: 'base',
          dest,
          content,
          source: 'templates/ci.yml',
        },
      ],
    },
    repo,
  );

describe('callsItself', () => {
  it.each([
    ['its own workflow', `uses: Acme/ci/${dest}@v1`, 'acme/CI', true],
    ['another repo’s', `uses: acme/ci/${dest}@v1`, 'acme/lib', false],
    [
      'another file of its own',
      'uses: acme/ci/.github/workflows/x.yml@v1',
      'acme/ci',
      false,
    ],
    ['no GitHub repo', `uses: undefined/${dest}@v1`, undefined, false],
  ])('%s', (_, content, repo, expected) => {
    expect(calls(content, repo)).toBe(expected);
  });
});
