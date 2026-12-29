/**
 * `createEslintConfig`: the one ESLint level for every karmaniverous repo
 * (strict and stylistic type-checked TypeScript, TSDoc syntax, sorted
 * imports, no unchecked type assertions, Prettier), Vitest rules for tests,
 * an optional file-length limit, and optional checks for Markdown links and
 * skills. Loaded by ESLint itself, so it imports
 * `eslint` (a peer).
 *
 * @module
 */
import eslint from '@eslint/js';
import markdown from '@eslint/markdown';
import vitest from '@vitest/eslint-plugin';
import type { Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import prettierConfig from 'eslint-config-prettier';
import markdownLinks from 'eslint-plugin-markdown-links';
import prettierPlugin from 'eslint-plugin-prettier';
import simpleImportSortPlugin from 'eslint-plugin-simple-import-sort';
import tsdocPlugin from 'eslint-plugin-tsdoc';
import tseslint from 'typescript-eslint';
import { z } from 'zod';

import { parseOrThrow } from '../util/parseOrThrow.ts';
import { justifyTests } from './justifyTests.ts';
import { skillFile, skillLimitsSchema } from './skillFile.ts';
import { uncheckedAssertions } from './uncheckedAssertions.ts';

/** Build and tool output no repo lints. */
const defaultIgnores = [
  '**/.rollup.cache/**',
  '**/coverage/**',
  '**/dist/**',
  '**/docs/**',
  '**/node_modules/**',
];

/** The extensions of the files linted as TypeScript. */
const typeScript = '{ts,tsx,mts,cts}';

const markdownFiles = '**/*.md';

/** How ESLint reads Markdown: as GitHub does, with YAML front matter. */
const markdownLanguage = {
  language: 'markdown/gfm',
  languageOptions: { frontmatter: 'yaml' },
} satisfies Linter.Config;

/** A link that is filled in later: `{name}.md`, `$DIR/a.md`. */
const placeholder = String.raw`\{\w|^\$\w`;

/** One object for every config: ESLint refuses a second plugin of the same name. */
const ownPlugin = {
  rules: {
    'justify-tests': justifyTests,
    'no-unchecked-assertion': uncheckedAssertions,
    'skill-file': skillFile,
  },
};

/** A rule's entry, without `warn`: ESLint passes when all it has is warnings. */
const ruleEntrySchema = z.custom<Linter.RuleEntry>(
  (value) =>
    ['off', 'error', 0, 2].includes(
      (Array.isArray(value) ? value[0] : value) as string | number,
    ),
  "a rule entry: 'error' or 'off', or an array starting with one",
);

/** Options for {@link createEslintConfig}. */
export const eslintOptionsSchema = z.strictObject({
  /** The most code lines a file may have (blank lines and comments not counted); no limit when absent. */
  maxLines: z.int().positive().optional(),
  /** Whether every test must say in its `meta` which harm it prevents and which bug it catches; off by default. */
  justifyTests: z.boolean().default(false),
  /** Whether links between the repo's Markdown files, and to their headings, must work; off by default. */
  markdownLinks: z.boolean().default(false),
  /** How long each `SKILL.md` may be; also wants front matter that an agent can read. Not checked when absent. */
  skills: skillLimitsSchema.optional(),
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
 * @param options - An optional line limit, whether tests must say why they
 * exist, checks for Markdown, extra ignores and rules.
 * @returns The config array; append the repo's own blocks after it, with
 * their findings as errors too.
 * @throws Error on an unknown option, or a rule set to `warn`.
 *
 * @example
 * ```ts
 * export default createEslintConfig({ maxLines: 300 });
 * ```
 */
export const createEslintConfig = (
  options: EslintOptions = {},
): Linter.Config[] => {
  const {
    maxLines,
    justifyTests: justify,
    markdownLinks: checkLinks,
    skills,
    ignores,
    rules,
    tsconfigRootDir,
  } = parseOrThrow(eslintOptionsSchema, options, 'createEslintConfig');

  return defineConfig(
    { ignores: [...defaultIgnores, ...ignores] },
    // Every finding is an error: ESLint passes when all it has is warnings.
    { linterOptions: { reportUnusedDisableDirectives: 'error' } },
    // These rules read JavaScript, and some of them crash on Markdown.
    { ...eslint.configs.recommended, ignores: [markdownFiles] },
    {
      files: [`**/*.${typeScript}`],
      extends: [
        tseslint.configs.strictTypeChecked,
        tseslint.configs.stylisticTypeChecked,
      ],
      languageOptions: {
        parserOptions: {
          projectService: true,
          tsconfigRootDir: tsconfigRootDir ?? process.cwd(),
        },
      },
      plugins: {
        prettier: prettierPlugin,
        'repo-tools': ownPlugin,
        'simple-import-sort': simpleImportSortPlugin,
        tsdoc: tsdocPlugin,
      },
      rules: {
        // `{ … } as T` hides a missing property: annotate, or use `satisfies`.
        '@typescript-eslint/consistent-type-assertions': [
          'error',
          { assertionStyle: 'as', objectLiteralTypeAssertions: 'never' },
        ],
        '@typescript-eslint/consistent-type-imports': 'error',
        // `map.get(key)!` is allowed; one that changes nothing is still an error.
        '@typescript-eslint/no-non-null-assertion': 'off',
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        'repo-tools/no-unchecked-assertion': 'error',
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
      files: [`**/*.{test,spec}.${typeScript}`],
      extends: [vitest.configs.recommended],
      rules: {
        'vitest/no-disabled-tests': 'error',
        ...(justify ? { 'repo-tools/justify-tests': 'error' } : {}),
      },
    },
    ...(checkLinks
      ? [
          {
            files: [markdownFiles],
            ...markdownLanguage,
            plugins: { markdown, 'markdown-links': markdownLinks },
            rules: {
              'markdown/no-missing-link-fragments': [
                'error',
                { allowPattern: placeholder },
              ],
              'markdown-links/no-missing-path': [
                'error',
                { ignorePaths: [`/${placeholder}/u`] },
              ],
            },
          } satisfies Linter.Config,
        ]
      : []),
    ...(skills
      ? [
          {
            files: ['**/SKILL.md'],
            ...markdownLanguage,
            plugins: { markdown, 'repo-tools': ownPlugin },
            rules: { 'repo-tools/skill-file': ['error', skills] },
          } satisfies Linter.Config,
        ]
      : []),
    prettierConfig,
  );
};
