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

const both = ['harm', 'catches'];
const meta = "{ meta: { harm: 'access', catches: 'a bug' } }";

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
      ["it('a', () => {});", both],
      ["it.each([1])('a %s', () => {});", both],
      ["it.each`a\n${1}`('a', () => {});", both],
      ["it.skipIf(x).each([1])('a', () => {});", both],
      ["import { it } from './fixtures'; it('a', () => {});", both],
      ["const it = base.extend({}); it('a', () => {});", both],
      ["it('a', options, () => {});", both],
      ["it('a', { meta: { harm: 'other', catches: ' ' } }, () => {});", both],
      [`describe('d', ${meta}, () => {}); it('a', () => {});`, both],
    ])('refuses %s', (code, expected) => {
      expect(findings(code)).toEqual(expected);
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
