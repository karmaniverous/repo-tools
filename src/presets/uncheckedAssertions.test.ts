import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { uncheckedAssertions } from './uncheckedAssertions.ts';

/** The findings in one line of TypeScript, by message id. */
const findings = (code: string) =>
  new Linter()
    .verify(
      code,
      {
        files: ['**/*.ts'],
        languageOptions: { parser: tseslint.parser },
        plugins: { own: { rules: { unchecked: uncheckedAssertions } } },
        rules: { 'own/unchecked': 'error' },
      },
      'a.ts',
    )
    .map(({ messageId, message }) => messageId ?? message);

describe('uncheckedAssertions', () => {
  it.each([
    ['x as unknown as T;', ['double']],
    ['(x as unknown) as T;', ['double']],
    ['f(x as object as T);', ['double']],
    ['<T>(<unknown>x);', ['double']],
    ['x as never;', ['never']],
    ['<never>x;', ['never']],
    ['const f = () => ({ a: 1 }) as never;', ['never']],
  ])('refuses %s', (code, expected) => {
    expect(findings(code)).toEqual(expected);
  });

  it.each([
    'x as T;',
    'x as unknown;',
    'x as const;',
    "(['a'] as const) as readonly string[];",
    'f(x as unknown) as T;',
    '[x as T] as U;',
    'const x: never = y;',
    'x as Promise<never>;',
    'x satisfies unknown as T;',
  ])('accepts %s', (code) => {
    expect(findings(code)).toEqual([]);
  });
});
