import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { gitRepoOf } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { gitPlace } from './gitPlace.ts';

const repo = useTempRepos();

describe('gitPlace', () => {
  it('gives the way up to the repo root and down from it', async () => {
    const root = await gitRepoOf(repo, { 'packages/core/x': '' });
    expect(gitPlace(root)).toEqual({ root: '.', path: '' });
    expect(gitPlace(join(root, 'packages/core'))).toEqual({
      root: '../..',
      path: 'packages/core',
    });
  });
});
