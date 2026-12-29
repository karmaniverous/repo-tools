/**
 * The repos `verify:repo` proves the tarball on: a library alone, a repo with
 * workspaces whose packages depend on each other, and an app that makes
 * releases but isn't on npm. Pure.
 *
 * @module
 */
import type { RepoFiles } from '../../src/testing/repoFiles.ts';

/** A documented function that adds `adds` to a number, and its test. */
const source = (
  name: string,
  adds = 1,
  { imports = '', body = 'a + 1' } = {},
): RepoFiles => ({
  'src/index.ts': `/**
 * A small library for the pack check.
 *
 * @packageDocumentation
 */
${imports}
/**
 * Add ${String(adds)} to a number.
 *
 * @param a - The number.
 * @returns The sum.
 */
export const ${name} = (a: number): number => ${body};
`,
  'src/index.test.ts': `import { expect, it } from 'vitest';

import { ${name} } from './index';

it(
  'adds',
  { meta: { harm: 'silent-failure', catches: 'a sum that is off by one' } },
  () => {
    expect(${name}(1)).toBe(${String(adds + 1)});
  },
);
`,
});

/** Every file of a package, under its directory. */
const under = (dir: string, files: RepoFiles): RepoFiles =>
  Object.fromEntries(
    Object.entries(files).map(([path, text]) => [`${dir}/${path}`, text]),
  );

const shared = {
  type: 'module',
  repository: 'github:acme/widget',
  prettier: '@karmaniverous/repo-tools/prettier',
};

const published = {
  type: 'module',
  version: '1.0.0',
  repository: 'github:acme/widget',
  exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
  files: ['dist'],
};

/** A repo that is one library. */
export const libraryRepo: RepoFiles = {
  'package.json': {
    ...shared,
    ...published,
    name: 'widget',
  },
  'README.md': '# widget\n',
  ...source('next'),
  // The test's `meta` compiles only with the types from the Vitest preset: the
  // repo's verify fails if the tarball loses them.
  'eslint.config.ts': `import { createEslintConfig } from '@karmaniverous/repo-tools/eslint';

export default createEslintConfig({
  justifyTests: true,
  tsconfigRootDir: import.meta.dirname,
});
`,
};

/**
 * A repo whose `client` needs `core` built first, though it sorts before it,
 * with a private package beside them.
 */
export const workspacesRepo: RepoFiles = {
  'package.json': {
    ...shared,
    name: 'widgets',
    private: true,
    workspaces: ['packages/core', 'packages/*'],
  },
  'README.md':
    '# widgets\n\n<!-- TYPEDOC_EXCLUDE -->\n\nLeft out of the docs.\n\n<!-- /TYPEDOC_EXCLUDE -->\n',
  // The seeded file documents every package; a private one is left out by naming the rest.
  'typedoc.json': {
    extends: ['@karmaniverous/repo-tools/typedoc/base.json'],
    entryPointStrategy: 'packages',
    entryPoints: ['./packages/core', './packages/client'],
    out: './docs/',
  },
  ...under('packages/core', {
    'package.json': { ...published, name: '@acme/core' },
    'README.md': '# core\n',
    ...source('next'),
  }),
  ...under('packages/client', {
    'package.json': {
      ...published,
      name: '@acme/client',
      dependencies: { '@acme/core': '^1.0.0' },
    },
    'README.md': '# client\n',
    ...source('nextButOne', 2, {
      imports: "import { next } from '@acme/core';\n",
      body: 'next(next(a))',
    }),
  }),
  ...under('packages/web', {
    'package.json': { name: 'web', private: true, type: 'module' },
    ...source('up'),
  }),
};

/**
 * A private app built with Vite, which a `release` script says makes
 * releases. Its page needs the DOM's types and Vite's.
 */
export const appRepo: RepoFiles = {
  'package.json': {
    ...shared,
    name: 'gadget',
    version: '1.0.0',
    private: true,
    scripts: { build: 'vite build', release: 'release-it' },
  },
  'README.md': '# gadget\n',
  'index.html':
    '<!doctype html>\n<title>gadget</title>\n<script type="module" src="/src/main.tsx"></script>\n',
  'src/main.tsx': `/**
 * The app's page.
 *
 * @module
 */
import { next } from './next';

document.title = \`\${import.meta.env.MODE} \${String(next(1))}\`;
`,
  'src/next.ts': `/**
 * Counts.
 *
 * @module
 */

/** The number after one. */
export const next = (a: number): number => a + 1;
`,
  'src/next.test.ts': `import { expect, it } from 'vitest';

import { next } from './next';

it('counts', () => {
  expect(next(1)).toBe(2);
});
`,
  // Its test needs no page, so no jsdom.
  'vitest.config.ts': `import { createVitestConfig } from '@karmaniverous/repo-tools/vitest';

export default createVitestConfig({
  root: import.meta.dirname,
  test: { environment: 'node' },
});
`,
};
