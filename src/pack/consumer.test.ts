import { describe, expect, it } from 'vitest';

import { library, usePackFixtures } from '../testing/packFixture.ts';

const { fixture, problems } = usePackFixtures();

const dual = (cjs: string): Parameters<typeof fixture>[0] => ({
  'package.json': {
    name: 'dual-lib',
    version: '1.0.0',
    type: 'module',
    exports: {
      '.': { import: './dist/index.mjs', require: './dist/index.cjs' },
    },
    files: ['dist'],
  },
  'dist/index.mjs': 'export const answer = 42;\n',
  'dist/index.cjs': cjs,
});

describe('proveConsumer', { timeout: 120_000 }, () => {
  it('loads an entry only require reaches with require', async () => {
    const root = await fixture({
      'package.json': {
        name: 'cjs-lib',
        version: '1.0.0',
        exports: { '.': { require: './dist/index.cjs' } },
        files: ['dist'],
      },
      'dist/index.cjs': 'module.exports = { answer: 42 };\n',
    });
    expect((await problems(root)).problems).toEqual([]);
  });

  it('loads both files of a dual entry, and names the one that fails', async () => {
    expect(
      (
        await problems(
          await fixture(dual('module.exports = { answer: 42 };\n')),
        )
      ).problems,
    ).toEqual([]);
    const [problem] = (
      await problems(
        await fixture(dual("throw new Error('broken cjs build');\n")),
      )
    ).problems;
    expect(problem).toBe(
      "an entry point won't load:\ndual-lib (require dist/index.cjs): broken cjs build",
    );
  });

  it.each([
    [
      'declares only modules',
      "declare module '*.md' {\n  const text: string;\n  export default text;\n}\n",
      0,
    ],
    ['is a module', 'export type Answer = 42;\n', 0],
    ['holds an error', 'declare const a: Missing;\n', 1],
  ])(
    'checks a types-only entry that %s',
    async (_name, declarations, count) => {
      const root = await fixture({
        ...library({
          exports: {
            '.': { types: './dist/index.d.ts', default: './dist/index.js' },
            './markdown': { types: './dist/markdown.d.ts' },
          },
        }),
        'dist/markdown.d.ts': declarations,
      });
      expect((await problems(root)).problems).toHaveLength(count);
    },
  );

  it('hides no error in an entry behind what a types-only one declares', async () => {
    const root = await fixture({
      ...library({
        exports: {
          '.': { types: './dist/index.d.ts', default: './dist/index.js' },
          './markdown': { types: './dist/markdown.d.ts' },
          './pages': { types: './dist/pages.d.ts' },
        },
      }),
      'dist/pages.d.ts': "export { default as other } from './other.md';\n",
      'dist/index.d.ts': "export { default as page } from './page.md';\n",
      'dist/markdown.d.ts':
        "declare module '*.md' {\n  const text: string;\n  export default text;\n}\n",
    });
    const found = (await problems(root)).problems;
    expect(found).toHaveLength(2);
    expect(found[0]).toContain('./page.md');
    expect(found[1]).toContain('./other.md');
  });

  it('fails an entry point that throws as it loads', async () => {
    const root = await fixture({
      ...library(),
      'dist/index.js': "throw new Error('boom at load');\n",
    });
    const [problem] = (await problems(root)).problems;
    expect(problem).toBe(
      "an entry point won't load:\nfixture-lib (import dist/index.js): boom at load",
    );
  });
});
