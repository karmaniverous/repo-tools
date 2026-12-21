import { describe, expect, it } from 'vitest';

import { destinationOf } from './names.ts';

describe('destinationOf', () => {
  it.each([
    ['gitignore', '.gitignore'],
    ['npmrc', '.npmrc'],
    ['npmignore', '.npmignore'],
    ['packages/service/gitignore', 'packages/service/.gitignore'],
    ['.gitattributes', '.gitattributes'],
    ['.github/workflows/ci.yml', '.github/workflows/ci.yml'],
    ['docs/gitignore.md', 'docs/gitignore.md'],
    ['nvmrc', 'nvmrc'],
  ])('%s is written as %s', (path, dest) => {
    expect(destinationOf(path)).toBe(dest);
  });
});
