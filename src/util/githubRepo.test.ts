import { describe, expect, it } from 'vitest';

import { githubRepoOf } from './githubRepo.ts';

describe('githubRepoOf', () => {
  it.each([
    ['github:acme/widget', 'acme/widget'],
    ['git@github.com:acme/widget.git', 'acme/widget'],
    [{ url: 'git+https://github.com/acme/widget.js.git' }, 'acme/widget.js'],
    [{ type: 'git', url: 'https://gitlab.com/acme/widget' }, undefined],
    [undefined, undefined],
  ])('reads %j as %s', (repository, expected) => {
    expect(githubRepoOf(repository, 'package.json')).toBe(expected);
  });

  it('names the file whose field it cannot read', () => {
    expect(() => githubRepoOf(1, 'x/package.json')).toThrow(
      'x/package.json repository',
    );
  });
});
