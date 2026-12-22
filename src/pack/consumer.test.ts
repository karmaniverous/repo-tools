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
