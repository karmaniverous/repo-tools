import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { kindsSchema, resolveKinds } from './kinds.ts';

const tempRepo = useTempRepos();

describe('kindsSchema', () => {
  it.each([
    [undefined, undefined],
    [[], []],
    [
      ['library', 'service'],
      ['library', 'service'],
    ],
  ])('accepts %j', (input, output) => {
    expect(kindsSchema.parse(input)).toEqual(output);
  });

  it.each([[['library', 'library']], [['site']]])('refuses %j', (input) => {
    expect(kindsSchema.safeParse(input).success).toBe(false);
  });
});

describe('resolveKinds', () => {
  it('uses the kinds given, even none, without detecting', async () => {
    expect(await resolveKinds([], 'f', '/no/such/dir')).toEqual([]);
  });

  it('detects the package’s kinds when none are given', async () => {
    const dir = await tempRepo({ 'package.json': { private: true } });
    expect(await resolveKinds(undefined, 'f', dir)).toEqual([]);
    const lib = await tempRepo({ 'package.json': { name: 'lib' } });
    expect(await resolveKinds(undefined, 'f', lib)).toEqual(['library']);
  });

  it('names the factory when the kinds are invalid', async () => {
    await expect(resolveKinds(['site'], 'f', '.')).rejects.toThrow(/^f: kinds/);
  });
});
