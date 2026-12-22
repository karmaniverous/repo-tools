import { describe, expect, it } from 'vitest';

import { githubRepoOf } from './githubRepo.ts';

describe('githubRepoOf', () => {
  it.each([
    ['github:acme/widget', 'acme/widget'],
    ['git@github.com:acme/widget.git', 'acme/widget'],
    [{ url: 'git+https://github.com/acme/widget.js.git' }, 'acme/widget.js'],
    ['acme/widget', 'acme/widget'],
    ['https://github.com/acme/widget/', 'acme/widget'],
    ['ssh://git@github.com/acme/widget.git#main', 'acme/widget'],
    ['gitlab:acme/widget', undefined],
    ['https://notgithub.com/acme/widget', undefined],
    ['https://gitlab.com/github/acme/widget', undefined],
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
