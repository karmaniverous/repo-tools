import { describe, expect, it } from 'vitest';

import { type Ownership, ownershipOf } from './ownership.ts';

describe('ownershipOf', () => {
  it.each<[string, Ownership]>([
    ['.gitignore', 'managed-block'],
    ['packages/service/.gitignore', 'managed-block'],
    ['.prettierignore', 'managed-block'],
    ['AGENTS.md', 'managed-block'],
    ['package.json', 'managed-keys'],
    ['packages/core/package.json', 'managed-keys'],
    ['.vscode/settings.json', 'merged-json'],
    ['.vscode/extensions.json', 'merged-json'],
    ['.vscode/nested/x.json', 'whole'],
    ['packages/a/.vscode/settings.json', 'whole'],
    ['eslint.config.ts', 'seeded'],
    ['tsconfig.json', 'seeded'],
    ['.release-it.ts', 'seeded'],
    ['packages/core/tsconfig.json', 'whole'],
    ['<package>/tsconfig.json', 'seeded'],
    ['<package>/.release-it.ts', 'seeded'],
    ['<package>/package.json', 'managed-keys'],
    ['<package>/tsdoc.json', 'whole'],
    ['.gitattributes', 'managed-block'],
    ['.nvmrc', 'whole'],
    ['CLAUDE.md', 'whole'],
    ['.github/workflows/ci.yml', 'seeded'],
    ['.github/workflows/other.yml', 'whole'],
  ])('%s is %s', (dest, ownership) => {
    expect(ownershipOf(dest)).toBe(ownership);
  });
});
