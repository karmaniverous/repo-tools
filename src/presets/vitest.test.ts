import { describe, expect, it } from 'vitest';

import { createVitestConfig } from './vitest.ts';

describe('createVitestConfig', () => {
  it('runs in Node and reports V8 coverage over src/, tests left out', async () => {
    expect((await createVitestConfig({ kinds: ['library'] })).test).toEqual({
      environment: 'node',
      coverage: {
        enabled: true,
        provider: 'v8',
        reporter: ['text', 'lcov'],
        include: ['src/**/*.ts'],
        exclude: ['src/**/*.test.ts'],
      },
    });
  });

  it('runs an app in jsdom and covers .tsx', async () => {
    const { test } = await createVitestConfig({ kinds: ['app'] });
    expect(test?.environment).toBe('jsdom');
    expect(test?.coverage).toMatchObject({
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}'],
    });
  });

  it('merges the repo options over the preset', async () => {
    const { test } = await createVitestConfig({
      test: { testTimeout: 30_000, coverage: { exclude: ['src/gen/**'] } },
    });
    expect(test?.testTimeout).toBe(30_000);
    expect(test?.coverage).toMatchObject({
      provider: 'v8',
      exclude: ['src/**/*.test.ts', 'src/gen/**'],
    });
  });

  it('refuses an unknown kind', async () => {
    await expect(
      createVitestConfig({ kinds: ['site'] as unknown as ['app'] }),
    ).rejects.toThrow(/createVitestConfig: kinds/);
  });
});
