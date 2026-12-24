import { describe, expect, it } from 'vitest';

import type { Detection } from '../detect/schema.ts';
import { layer, one, t, two } from '../testing/catalog.ts';
import { buildCatalog, selectFor } from './catalog.ts';
import type { Template } from './discover.ts';

describe('selectFor', () => {
  const pkg = (
    dir: string,
    kinds: Detection['packages'][number]['kinds'],
    template = false,
  ) => ({
    dir,
    kinds,
    bin: false,
    api: true,
    template,
    releases: !template && kinds.includes('library'),
  });
  const repoOf = (
    shape: Detection['shape'],
    ...packages: Detection['packages']
  ): Detection => ({ root: '/r', shape, packages });
  const picked = (templates: Template[], detection: Detection, layers = one) =>
    selectFor(buildCatalog(templates, layers), detection).map((d) => [
      d.dest,
      d.templates.map((x) => x.content),
    ]);

  it('keeps the templates in the repo’s folders and drops empty destinations', () => {
    expect(
      picked(
        [
          t(0, 'base', 'CLAUDE.md', 'theirs'),
          t(1, 'service', 'CLAUDE.md', 'mine'),
          t(0, 'base', '.gitignore', 'a'),
          t(0, 'app', '.gitignore', 'b'),
          t(0, 'workspaces', 'only-workspaces'),
        ],
        repoOf('root', pkg('.', ['app'])),
        two(['CLAUDE.md']),
      ),
    ).toEqual([
      ['.gitignore', ['a', 'b']],
      ['CLAUDE.md', ['theirs']],
    ]);
  });

  it('uses the replacement where it applies', () => {
    expect(
      picked(
        [
          t(0, 'base', 'CLAUDE.md', 'theirs'),
          t(1, 'service', 'CLAUDE.md', 'mine'),
        ],
        repoOf('root', pkg('.', ['service'])),
        two(['CLAUDE.md']),
      ),
    ).toEqual([['CLAUDE.md', ['mine']]]);
  });

  it.each([
    ['with it', ['service'] as const, ['mine', 'last']],
    ['without it', [] as const, ['theirs', 'last']],
  ])(
    'replaces a managed block in a repo that gets the replacement: %s',
    (_name, kinds, expected) => {
      expect(
        picked(
          [
            t(0, 'base', 'AGENTS.md', 'theirs'),
            t(1, 'service', 'AGENTS.md', 'mine'),
            t(2, 'base', 'AGENTS.md', 'last'),
          ],
          repoOf('root', pkg('.', [...kinds])),
          [...two(['AGENTS.md']), layer('L2')],
        ),
      ).toEqual([['AGENTS.md', expected]]);
    },
  );

  it('replaces a managed block of a package folder', () => {
    expect(
      picked(
        [
          t(0, 'package', '<package>/.gitignore', 'theirs'),
          t(1, 'package', '<package>/.gitignore', 'mine'),
        ],
        repoOf('workspaces', pkg('packages/a', [])),
        two(['<package>/.gitignore']),
      ),
    ).toEqual([['packages/a/.gitignore', ['mine']]]);
  });

  it('gives a repo the last seeded file among its folders', () => {
    const templates = [
      t(0, 'base', 'tsconfig.json', 'base'),
      t(0, 'library', 'tsconfig.json', 'library'),
    ];
    expect(picked(templates, repoOf('root', pkg('.', ['library'])))).toEqual([
      ['tsconfig.json', ['library']],
    ]);
    expect(picked(templates, repoOf('root', pkg('.', ['app'])))).toEqual([
      ['tsconfig.json', ['base']],
    ]);
  });

  it('joins what a root folder and the package folders write in one package', () => {
    const service = pkg('packages/service', ['service']);
    expect(
      picked(
        [
          t(0, 'package', '<package>/package.json', '{"scripts":{"a":"x"}}'),
          t(0, 'package', '<package>/p.md', 'whole'),
          t(
            1,
            'service',
            'packages/service/package.json',
            '{"scripts":{"b":"y"}}',
          ),
        ],
        repoOf('workspaces', service, pkg('packages/core', ['library'])),
        two(),
      ),
    ).toEqual([
      [
        'packages/service/package.json',
        ['{"scripts":{"a":"x"}}', '{"scripts":{"b":"y"}}'],
      ],
      ['packages/service/p.md', ['whole']],
      ['packages/core/p.md', ['whole']],
      ['packages/core/package.json', ['{"scripts":{"a":"x"}}']],
    ]);
  });

  it.each([
    ['the root folder’s in one layer', 0, 0, true, 'root'],
    ['a later layer’s root folder’s', 0, 1, true, 'root'],
    ['a later layer’s package folder’s', 1, 0, true, 'package'],
    ['a root folder’s whole file', 1, 0, false, 'root'],
  ])(
    'takes %s over a seeded file both write',
    (_n, packageLayer, rootLayer, rootSeeds, winner) => {
      const spelledOut = 'packages/service/knip.config.ts';
      const layers = two().map((l, i) =>
        rootSeeds && i === rootLayer ? { ...l, seeds: [spelledOut] } : l,
      );
      expect(
        picked(
          [
            t(packageLayer, 'package', '<package>/knip.config.ts', 'package'),
            t(rootLayer, 'service', spelledOut, 'root'),
          ],
          repoOf('workspaces', pkg('packages/service', ['service'])),
          layers,
        ),
      ).toEqual([[spelledOut, [winner]]]);
    },
  );

  it('checks a spelled-out package.json against the package folders the package gets', () => {
    const select =
      (names: string[], ...kinds: Detection['packages'][number]['kinds']) =>
      () =>
        picked(
          [
            t(
              0,
              'package-library',
              '<package>/package.json',
              '{"scripts":{"a":"x"}}',
            ),
            t(
              1,
              'package-library',
              '<package>/package.json',
              '{"scripts":{"a":"y"}}',
              ['a'],
            ),
            t(
              2,
              'service',
              'packages/service/package.json',
              '{"scripts":{"a":"z"}}',
              names,
            ),
          ],
          repoOf('workspaces', pkg('packages/service', kinds)),
          [
            layer('L0'),
            { ...layer('L1'), replacesScripts: ['a'] },
            { ...layer('L2'), replacesScripts: names },
          ],
        );
    expect(select([], 'service')).not.toThrow();
    expect(select(['a'], 'library', 'service')).not.toThrow();
    expect(select([], 'library', 'service')).toThrow(
      'list it in replacesScripts',
    );
  });

  it('fails when a root folder and a package folder write one whole file', () => {
    expect(() =>
      picked(
        [
          t(0, 'package', '<package>/tsdoc.json'),
          t(1, 'service', 'packages/service/tsdoc.json'),
        ],
        repoOf('workspaces', pkg('packages/service', ['service'])),
        two(),
      ),
    ).toThrow(
      'packages/service/tsdoc.json is shipped twice: by L1: templates/service/packages/service/tsdoc.json and by L0: templates/package/<package>/tsdoc.json',
    );
  });

  it('places the package folders in each workspace package, and nowhere else', () => {
    const templates = [
      t(0, 'base', 'x.md', 'root'),
      t(0, 'package', '<package>/p.md', '{{packageRoot}} {{packageRoot}}'),
      t(0, 'package-library', '<package>/l.md', 'lib'),
    ];
    expect(
      picked(
        templates,
        repoOf(
          'workspaces',
          pkg('packages/core', ['library']),
          pkg('packages/service/client', ['app']),
          pkg('packages/template', ['library'], true),
        ),
      ),
    ).toEqual([
      ['x.md', ['root']],
      ['packages/core/l.md', ['lib']],
      ['packages/core/p.md', ['../.. ../..']],
      ['packages/service/client/p.md', ['../../.. ../../..']],
    ]);
    expect(picked(templates, repoOf('root', pkg('.', ['library'])))).toEqual([
      ['x.md', ['root']],
    ]);
  });

  it.each([
    ['in packages/', ['.', 'packages/a', 'packages/a/client'], ''],
    [
      'in no particular order',
      ['src/h', 'src/ch'],
      ' --ignore-pattern src/ch/ --ignore-pattern src/h/',
    ],
    ['with a bracket', ['apps/x(old)'], ' --ignore-pattern \\"apps/x(old)/\\"'],
    ['with a space', ['my apps/x'], ' --ignore-pattern \\"my apps/x/\\"'],
    ['outside it', ['packages/a', 'src/b'], ' --ignore-pattern src/b/'],
    [
      'in a folder like it',
      ['packages-old/a'],
      ' --ignore-pattern packages-old/a/',
    ],
  ])(
    'has the root’s ESLint leave out the packages: %s',
    (_name, dirs, more) => {
      expect(
        picked(
          [t(0, 'workspaces', 'x', 'eslint {{ignorePackages}} .')],
          repoOf('workspaces', ...dirs.map((dir) => pkg(dir, []))),
        ),
      ).toEqual([['x', [`eslint --ignore-pattern packages/${more} .`]]]);
    },
  );

  it('has the root’s ESLint cover a template package outside packages/, which has no lint of its own', () => {
    expect(
      picked(
        [t(0, 'workspaces', 'x', '{{ignorePackages}}')],
        repoOf('workspaces', pkg('starter', [], true)),
      ),
    ).toEqual([['x', ['--ignore-pattern packages/']]]);
  });
});
