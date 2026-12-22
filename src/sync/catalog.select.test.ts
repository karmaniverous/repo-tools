import { describe, expect, it } from 'vitest';

import type { Detection } from '../detect/schema.ts';
import { one, t, two } from '../testing/catalog.ts';
import { buildCatalog, selectFor } from './catalog.ts';
import type { Template } from './discover.ts';

describe('selectFor', () => {
  const pkg = (
    dir: string,
    kinds: Detection['packages'][number]['kinds'],
    template = false,
  ) => ({ dir, kinds, bin: false, template });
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
});
