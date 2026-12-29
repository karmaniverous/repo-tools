import { ESLint, type Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { createEslintConfig } from './eslint.ts';

/** The block that carries the level's own rules. */
const levelBlock = (config: Linter.Config[]): Linter.Config => {
  const block = config.find((c) => c.rules?.['tsdoc/syntax'] !== undefined);
  if (!block) throw new Error('no level block');
  return block;
};

/** What ESLint applies to a file under the preset. */
const resolvedConfig = async (
  file: string,
  options?: Parameters<typeof createEslintConfig>[0],
) => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: createEslintConfig(options),
  });
  return (await eslint.calculateConfigForFile(file)) as {
    rules: Partial<Record<string, [number, ...unknown[]]>>;
    languageOptions: object;
    linterOptions: { reportUnusedDisableDirectives: number };
  };
};

describe('createEslintConfig', () => {
  it('lints TypeScript at the one level, with no line limit by default', () => {
    const block = levelBlock(createEslintConfig());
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

  it.each(['a.ts', 'a.tsx', 'a.mts', 'a.cts', 'a.test.ts', 'a.test.tsx'])(
    'runs every strict and stylistic rule but one on %s, with type information',
    async (file) => {
      const { rules, languageOptions } = await resolvedConfig(file);
      const strict = [
        ...tseslint.configs.strictTypeChecked,
        ...tseslint.configs.stylisticTypeChecked,
      ]
        .flatMap((config) => Object.entries(config.rules ?? {}))
        .filter(([, entry]) => [entry].flat()[0] !== 'off')
        .map(([name]) => name);
      expect(strict).toContain('@typescript-eslint/no-floating-promises');
      expect(strict.filter((name) => rules[name]?.[0] !== 2)).toEqual([
        '@typescript-eslint/no-non-null-assertion',
      ]);
      expect(languageOptions).toMatchObject({
        parserOptions: { projectService: true },
      });
    },
  );

  it.each(['src/a.ts', 'src/a.test.ts', 'src/a.spec.tsx'])(
    'bans unchecked type assertions in %s',
    async (file) => {
      const { rules } = await resolvedConfig(file);
      expect(rules['repo-tools/no-unchecked-assertion']?.[0]).toBe(2);
      expect(rules['@typescript-eslint/consistent-type-assertions']).toEqual([
        2,
        { assertionStyle: 'as', objectLiteralTypeAssertions: 'never' },
      ]);
    },
  );

  it('can be used twice in one config', async () => {
    const eslint = new ESLint({
      overrideConfigFile: true,
      overrideConfig: [...createEslintConfig(), ...createEslintConfig()],
    });
    await expect(
      eslint.calculateConfigForFile('src/a.ts'),
    ).resolves.toBeDefined();
  });

  it.each(['src/a.ts', 'src/a.test.ts', 'src/a.spec.tsx', 'a.js'])(
    'makes every finding in %s an error, because ESLint passes on warnings',
    async (file) => {
      const { rules, linterOptions } = await resolvedConfig(file);
      expect(Object.keys(rules)).not.toEqual([]);
      expect(
        Object.keys(rules).filter((name) => rules[name]?.[0] === 1),
      ).toEqual([]);
      expect(linterOptions.reportUnusedDisableDirectives).toBe(2);
    },
  );

  it.each([
    ['src/a.test.ts', 2],
    ['src/a.spec.tsx', 2],
    ['src/a.ts', undefined],
  ])('applies the Vitest rules to tests only: %s', async (file, severity) => {
    const { rules } = await resolvedConfig(file);
    expect(rules['vitest/no-disabled-tests']?.[0]).toBe(severity);
  });

  it('makes tests say why they exist only when asked to, and nothing but tests', async () => {
    const justifyTests = { harms: { 'wrong-invoice': 'a client pays twice' } };
    const entry = async (
      file: string,
      options?: Parameters<typeof createEslintConfig>[0],
    ) =>
      (await resolvedConfig(file, options)).rules['repo-tools/justify-tests'];
    expect(await entry('src/a.test.ts', { justifyTests })).toEqual([
      2,
      justifyTests,
    ]);
    expect(await entry('src/a.ts', { justifyTests })).toBeUndefined();
    expect(await entry('src/a.test.ts')).toBeUndefined();
  });

  it('limits code lines when maxLines is set', () => {
    expect(levelBlock(createEslintConfig({ maxLines: 300 })).rules).toEqual(
      expect.objectContaining({
        'max-lines': [
          'error',
          { max: 300, skipBlankLines: true, skipComments: true },
        ],
      }),
    );
  });

  it('applies the repo rules after the level, and its ignores beside the defaults', () => {
    const config = createEslintConfig({
      ignores: ['generated/**'],
      rules: { 'tsdoc/syntax': 'off', eqeqeq: ['error', 'smart'] },
    });
    expect(levelBlock(config).rules?.['tsdoc/syntax']).toBe('off');
    expect(levelBlock(config).rules?.eqeqeq).toEqual(['error', 'smart']);
    expect(config[0]?.ignores).toEqual(
      expect.arrayContaining(['**/dist/**', 'generated/**']),
    );
  });

  it('resolves the TypeScript project from the given directory', () => {
    const block = levelBlock(createEslintConfig({ tsconfigRootDir: '/repo' }));
    expect(block.languageOptions).toMatchObject({
      parserOptions: { tsconfigRootDir: '/repo' },
    });
  });

  it('ends with eslint-config-prettier, so formatting rules stay off', () => {
    const config = createEslintConfig();
    expect(config.at(-1)?.rules?.curly).toBe(0);
  });

  it.each([
    [{ maxLines: 0 }, /maxLines/],
    [{ justifyTests: { harms: { access: 'x' } } }, /already a shared harm/],
    [{ rules: { x: {} } }, /a rule entry/],
    [{ rules: { x: 'warn' } }, /a rule entry/],
    [{ rules: { x: 1 } }, /a rule entry/],
    [{ rules: { x: ['warn', {}] } }, /a rule entry/],
    [{ other: true }, /other/],
  ])('refuses %j', (options, message) => {
    expect(() =>
      createEslintConfig(options as Parameters<typeof createEslintConfig>[0]),
    ).toThrow(message);
  });
});
