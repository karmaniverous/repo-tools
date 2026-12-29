import { describe, expect, it } from 'vitest';

import type { Kind } from '../detect/schema.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { createVitestConfig } from './vitest.ts';

const tempRepo = useTempRepos();

describe('createVitestConfig', () => {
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
    const kinds: string[] = ['site'];
    await expect(
      createVitestConfig({ kinds: kinds as Kind[] }),
    ).rejects.toThrow(/createVitestConfig: kinds/);
  });
});
