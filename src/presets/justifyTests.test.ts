import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { justifyTests } from './justifyTests.ts';

/** What is wrong with each test in a file. */
const findings = (code: string) =>
  new Linter()
    .verify(
      code,
      {
        files: ['**/*.ts'],
        languageOptions: { parser: tseslint.parser },
        plugins: { own: { rules: { justify: justifyTests } } },
        rules: { 'own/justify': 'error' },
      },
      'a.ts',
    )
    .map(({ messageId, message }) => messageId ?? message);

describe(
  'justifyTests',
  {
    meta: {
      harm: 'silent-failure',
      catches: 'a test that gives no reason passes lint',
    },
  },
  () => {
    it.each([
      "it.each`a\n${1}`('a', () => {});",
      "it.skipIf(x).each([1])('a', () => {});",
      "import { it } from './fixtures'; it('a', () => {});",
      "import { it as base } from 'vitest'; base('a', () => {});",
      "const dbTest = it.extend({}).override({}); dbTest('a', () => {});",
      "import { base } from './fixtures'; const it = base.extend({}); it('a', () => {});",
      "it('a', options, () => {});",
      "it('a', { meta: { harm: 'other', catches: ' ' } }, () => {});",
    ])('refuses %s', (code) => {
      expect(findings(code)).toEqual(['harm', 'catches']);
    });
  },
);

it(
  'takes each field from any `describe` around the test',
  {
    meta: {
      harm: 'broken-upgrade',
      catches: 'tests that have a reason fail lint in every repo that upgrades',
    },
  },
  () => {
    expect(
      findings(`describe.each([1])('d', { meta: { harm: 'access' } }, () => {
        describe('e', () => { it('a', { meta: { catches: 'a bug' } }, () => {}); });
      });`),
    ).toEqual([]);
  },
);
