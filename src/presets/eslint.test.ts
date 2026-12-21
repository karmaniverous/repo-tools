import type { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { createEslintConfig } from './eslint.ts';

const tempRepo = useTempRepos();

/** The block that carries the level's own rules. */
const levelBlock = (config: Linter.Config[]): Linter.Config => {
  const block = config.find((c) => c.rules?.['tsdoc/syntax'] !== undefined);
  if (!block) throw new Error('no level block');
  return block;
};

const testBlock = (config: Linter.Config[]): Linter.Config | undefined =>
  config.find((c) => c.plugins?.vitest !== undefined);

describe('createEslintConfig', () => {
  it('lints TypeScript at the one level, with no line limit by default', async () => {
    const block = levelBlock(await createEslintConfig());
    expect(block.files).toEqual(['**/*.ts', '**/*.mts', '**/*.cts']);
    expect(block.rules).toMatchObject({
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'prettier/prettier': 'error',
      'simple-import-sort/imports': 'error',
    });
    expect(block.rules).not.toHaveProperty('max-lines');
  });

  it('runs the strict and stylistic type-checked rules on those files', async () => {
    const config = await createEslintConfig();
    const rulesFor = (rule: string) =>
      config.filter(
        (c) =>
          c.rules?.[rule] !== undefined &&
          JSON.stringify(c.files) === JSON.stringify(levelBlock(config).files),
      );
    expect(rulesFor('@typescript-eslint/no-unsafe-assignment')).not.toEqual([]);
    expect(rulesFor('@typescript-eslint/prefer-optional-chain')).not.toEqual(
      [],
    );
  });

  it('adds .tsx files for an app, to the level and to tests', async () => {
    const config = await createEslintConfig({ kinds: ['library', 'app'] });
    expect(levelBlock(config).files).toContain('**/*.tsx');
    expect(testBlock(config)?.files).toEqual([
      '**/*.test.ts',
      '**/*.test.mts',
      '**/*.test.cts',
      '**/*.test.tsx',
    ]);
  });

  it('limits code lines when maxLines is set', async () => {
    expect(
      levelBlock(await createEslintConfig({ maxLines: 300 })).rules,
    ).toEqual(
      expect.objectContaining({
        'max-lines': [
          'error',
          { max: 300, skipBlankLines: true, skipComments: true },
        ],
      }),
    );
  });

  it('applies the repo rules after the level, and its ignores beside the defaults', async () => {
    const config = await createEslintConfig({
      ignores: ['generated/**'],
      rules: { 'tsdoc/syntax': 'error' },
    });
    expect(levelBlock(config).rules?.['tsdoc/syntax']).toBe('error');
    expect(config[0]?.ignores).toEqual(
      expect.arrayContaining(['**/dist/**', 'generated/**']),
    );
  });

  it('resolves the TypeScript project from the given directory', async () => {
    const block = levelBlock(
      await createEslintConfig({ kinds: [], tsconfigRootDir: '/repo' }),
    );
    expect(block.languageOptions).toMatchObject({
      parserOptions: { tsconfigRootDir: '/repo' },
    });
  });

  it('detects the kinds of the package in tsconfigRootDir when none are given', async () => {
    const dir = await tempRepo({
      'package.json': { private: true, devDependencies: { vite: '*' } },
    });
    expect(
      levelBlock(await createEslintConfig({ tsconfigRootDir: dir })).files,
    ).toContain('**/*.tsx');
  });

  it('ends with eslint-config-prettier, so formatting rules stay off', async () => {
    const config = await createEslintConfig();
    expect(config.at(-1)?.rules?.curly).toBe(0);
  });

  it.each([
    [{ kinds: ['site'] }, /kinds/],
    [{ kinds: ['app', 'app'] }, /kinds repeat/],
    [{ maxLines: 0 }, /maxLines/],
    [{ rules: { x: {} } }, /a rule entry/],
    [{ other: true }, /other/],
  ])('refuses %j', async (options, message) => {
    await expect(
      createEslintConfig(options as Parameters<typeof createEslintConfig>[0]),
    ).rejects.toThrow(message);
  });
});
