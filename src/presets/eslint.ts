/**
 * `createEslintConfig`: the one ESLint level for every karmaniverous repo
 * (strict and stylistic type-checked TypeScript, TSDoc syntax, sorted
 * imports, Prettier), Vitest rules for tests, and an optional file-length
 * limit. Loaded by ESLint itself, so it imports `eslint` (a peer).
 *
 * @module
 */
import eslint from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import type { Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import prettierConfig from 'eslint-config-prettier';
import prettierPlugin from 'eslint-plugin-prettier';
import simpleImportSortPlugin from 'eslint-plugin-simple-import-sort';
import tsdocPlugin from 'eslint-plugin-tsdoc';
import tseslint from 'typescript-eslint';
import { z } from 'zod';

import { parseOrThrow } from '../util/parseOrThrow.ts';
import { kindsSchema, resolveKinds } from './kinds.ts';

/** Build and tool output no repo lints. */
const defaultIgnores = [
  '**/.rollup.cache/**',
  '**/coverage/**',
  '**/dist/**',
  '**/docs/**',
  '**/node_modules/**',
];

const ruleEntrySchema = z.custom<Linter.RuleEntry>(
  (value) =>
    typeof value === 'string' ||
    typeof value === 'number' ||
    Array.isArray(value),
  'a rule entry: a severity, or an array starting with one',
);

/** Options for {@link createEslintConfig}. */
export const eslintOptionsSchema = z.strictObject({
  /** The kinds the linted code has; `app` adds `.tsx` files. Detected from the package in `tsconfigRootDir` when absent. */
  kinds: kindsSchema,
  /** The most code lines a file may have (blank lines and comments not counted); no limit when absent. */
  maxLines: z.int().positive().optional(),
  /** Globs ignored besides build and tool output. */
  ignores: z.array(z.string()).default([]),
  /** Rules for TypeScript files, applied after the level's own. */
  rules: z.record(z.string(), ruleEntrySchema).default({}),
  /** The directory the TypeScript project service resolves from; the current directory by default. */
  tsconfigRootDir: z.string().optional(),
});

/** Options for {@link createEslintConfig}, as written. */
export type EslintOptions = z.input<typeof eslintOptionsSchema>;

/**
 * Build a repo's flat ESLint config.
 *
 * @param options - Kinds, an optional line limit, extra ignores and rules.
 * @returns The config array; append the repo's own blocks after it.
 * @throws Error on an unknown kind or option, or no `package.json` to detect kinds from.
 *
 * @example
 * ```ts
 * export default createEslintConfig({ maxLines: 300 });
 * ```
 */
export const createEslintConfig = async (
  options: EslintOptions = {},
): Promise<Linter.Config[]> => {
  const { maxLines, ignores, rules, ...given } = parseOrThrow(
    eslintOptionsSchema,
    options,
    'createEslintConfig',
  );
  const tsconfigRootDir = given.tsconfigRootDir ?? process.cwd();
  const kinds = await resolveKinds(
    given.kinds,
    'createEslintConfig',
    tsconfigRootDir,
  );
  const files = ['**/*.ts', '**/*.mts', '**/*.cts'];
  if (kinds.includes('app')) files.push('**/*.tsx');

  return defineConfig(
    { ignores: [...defaultIgnores, ...ignores] },
    // Every finding is an error: ESLint passes when all it has is warnings.
    { linterOptions: { reportUnusedDisableDirectives: 'error' } },
    eslint.configs.recommended,
    {
      files,
      extends: [
        tseslint.configs.strictTypeChecked,
        tseslint.configs.stylisticTypeChecked,
      ],
      languageOptions: {
        parserOptions: {
          projectService: true,
          tsconfigRootDir,
        },
      },
      plugins: {
        prettier: prettierPlugin,
        'simple-import-sort': simpleImportSortPlugin,
        tsdoc: tsdocPlugin,
      },
      rules: {
        '@typescript-eslint/consistent-type-imports': 'error',
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        'simple-import-sort/imports': 'error',
        'simple-import-sort/exports': 'error',
        'tsdoc/syntax': 'error',
        'prettier/prettier': 'error',
        ...(maxLines === undefined
          ? {}
          : {
              'max-lines': [
                'error',
                { max: maxLines, skipBlankLines: true, skipComments: true },
              ],
            }),
        ...rules,
      },
    },
    {
      files: files.map((glob) => glob.replace('*.', '*.test.')),
      extends: [vitest.configs.recommended],
      rules: { 'vitest/no-disabled-tests': 'error' },
    },
    prettierConfig,
  );
};
