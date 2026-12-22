import { ESLint, type Linter } from 'eslint';
import tseslint from 'typescript-eslint';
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

  it.each(['src/a.ts', 'src/a.test.ts', 'src/a.test.tsx'])(
    'runs every strict and stylistic rule on %s, with type information',
    async (file) => {
      const eslint = new ESLint({
        overrideConfigFile: true,
        overrideConfig: await createEslintConfig({ kinds: ['app'] }),
      });
      const { rules, languageOptions } = (await eslint.calculateConfigForFile(
        file,
      )) as {
        rules: Partial<Record<string, [number, ...unknown[]]>>;
        languageOptions: object;
      };
      const strict = [
        ...tseslint.configs.strictTypeChecked,
        ...tseslint.configs.stylisticTypeChecked,
      ]
        .flatMap((config) => Object.entries(config.rules ?? {}))
        .filter(([, entry]) => [entry].flat()[0] !== 'off')
        .map(([name]) => name);
      expect(strict).toContain('@typescript-eslint/no-floating-promises');
      expect(strict.filter((name) => rules[name]?.[0] !== 2)).toEqual([]);
      expect(languageOptions).toMatchObject({
        parserOptions: { projectService: true },
      });
    },
  );

  it.each(['src/a.ts', 'src/a.test.ts', 'src/a.test.tsx', 'a.js'])(
    'makes every finding in %s an error, because ESLint passes on warnings',
    async (file) => {
      const eslint = new ESLint({
        overrideConfigFile: true,
        overrideConfig: await createEslintConfig({ kinds: ['app'] }),
      });
      const { rules, linterOptions } = (await eslint.calculateConfigForFile(
        file,
      )) as {
        rules: Record<string, [number, ...unknown[]]>;
        linterOptions: { reportUnusedDisableDirectives: number };
      };
      expect(Object.keys(rules)).not.toEqual([]);
      expect(Object.keys(rules).filter((name) => rules[name][0] === 1)).toEqual(
        [],
      );
      expect(linterOptions.reportUnusedDisableDirectives).toBe(2);
    },
  );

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
      rules: { 'tsdoc/syntax': 'off' },
    });
    expect(levelBlock(config).rules?.['tsdoc/syntax']).toBe('off');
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
