import { describe, expect, it } from 'vitest';
import { configDefaults } from 'vitest/config';

import { useTempRepos } from '../testing/tempRepo.ts';
import { createVitestConfig } from './vitest.ts';

const tempRepo = useTempRepos();

describe('createVitestConfig', () => {
  it('runs in Node and reports V8 coverage over src/, tests left out', async () => {
    expect((await createVitestConfig({ kinds: ['library'] })).test).toEqual({
      environment: 'node',
      exclude: [...configDefaults.exclude, '**/dist/**', '**/.rollup.cache/**'],
      testTimeout: 30_000,
      hookTimeout: 30_000,
      teardownTimeout: 30_000,
      expect: { poll: { timeout: 10_000 } },
      coverage: {
        enabled: true,
        provider: 'v8',
        reporter: ['text', 'lcov'],
        include: ['src/**/*.ts'],
        exclude: ['src/**/*.{test,spec}.ts'],
      },
    });
  });

  it('runs an app in jsdom and covers .tsx', async () => {
    const { test } = await createVitestConfig({ kinds: ['app'] });
    expect(test?.environment).toBe('jsdom');
    expect(test?.coverage).toMatchObject({
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.{test,spec}.{ts,tsx}'],
    });
  });

  it('detects the kinds of the package at root when none are given', async () => {
    const root = await tempRepo({
      'package.json': { private: true, devDependencies: { vite: '*' } },
    });
    const { test } = await createVitestConfig({ root });
    expect(test?.environment).toBe('jsdom');
  });

  it('merges the repo options over the preset', async () => {
    const { test } = await createVitestConfig({
      test: { testTimeout: 60_000, coverage: { exclude: ['src/gen/**'] } },
    });
    expect(test?.testTimeout).toBe(60_000);
    expect(test?.hookTimeout).toBe(30_000);
    expect(test?.coverage).toMatchObject({
      provider: 'v8',
      exclude: ['src/**/*.{test,spec}.ts', 'src/gen/**'],
    });
  });

  it('refuses an unknown kind', async () => {
    await expect(
      // @ts-expect-error -- not a kind
      createVitestConfig({ kinds: ['site'] }),
    ).rejects.toThrow(/createVitestConfig: kinds/);
  });
});
