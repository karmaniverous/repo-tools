import { describe, expect, it } from 'vitest';

import { builtInTokens, renderTokens } from './tokens.ts';

const tokens = { ciMajor: '1', vcMajor: '7' };

describe('renderTokens', () => {
  it.each([
    ['a token', 'uses: ci.yml@v{{ciMajor}}', 'uses: ci.yml@v1'],
    ['several tokens', '{{ciMajor}}/{{vcMajor}}/{{ciMajor}}', '1/7/1'],
    [
      'a GitHub expression, untouched',
      'group: ${{ github.workflow }}-${{ github.ref }}',
      'group: ${{ github.workflow }}-${{ github.ref }}',
    ],
    ['text with no braces', 'plain text', 'plain text'],
    ['single braces', '{ciMajor}', '{ciMajor}'],
  ])('replaces %s', (_name, content, expected) => {
    expect(renderTokens(content, tokens, 'base/x')).toBe(expected);
  });

  it.each([
    ['an unknown name', '{{nope}}', '{{nope}}'],
    ['a name with spaces', '{{ ciMajor }}', '{{ ciMajor }}'],
    ['an empty name', 'x {{}} y', '{{}}'],
  ])(
    'fails on %s, naming the template and the token',
    (_name, content, token) => {
      expect(() => renderTokens(content, tokens, 'base/x')).toThrow(
        `base/x: unknown token ${token}; known tokens: ciMajor, vcMajor`,
      );
    },
  );

  it('documents ciMajor as 1, the ci major repo-tools targets', () => {
    expect(builtInTokens).toEqual({ ciMajor: '1' });
  });
});
