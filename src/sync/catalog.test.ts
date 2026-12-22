import { describe, expect, it } from 'vitest';

import type { Detection } from '../detect/schema.ts';
import { buildCatalog, selectFor } from './catalog.ts';
import type { Template } from './discover.ts';
import type { Extension } from './extension.ts';
import type { Folder } from './folders.ts';

const layer = (name: string, replaces: string[] = []): Extension => ({
  name,
  templates: `/${name}`,
  replaces,
  tokens: {},
});

const t = (
  layerIndex: number,
  folder: Folder,
  dest: string,
  content = '',
): Template => ({
  layer: layerIndex,
  folder,
  source: `L${String(layerIndex)}: templates/${folder}/${dest}`,
  dest,
  content,
});

const one = [layer('L0')];
const two = (replaces: string[] = []) => [layer('L0'), layer('L1', replaces)];

describe('buildCatalog', () => {
  it('groups by destination, sorted, with parts by layer then folder order', () => {
    const catalog = buildCatalog(
      [
        t(1, 'base', '.gitignore', 'c'),
        t(0, 'library', '.gitignore', 'b'),
        t(0, 'base', '.gitignore', 'a'),
        t(0, 'base', '.editorconfig'),
      ],
      two(),
    );
    expect(catalog.map((d) => [d.dest, d.ownership])).toEqual([
      ['.editorconfig', 'whole'],
      ['.gitignore', 'managed-block'],
    ]);
    expect(catalog[1].templates.map((x) => x.content)).toEqual(['a', 'b', 'c']);
  });

  it.each<[string, Folder, Folder]>([
    ['base and a kind', 'base', 'library'],
    ['two kinds', 'library', 'service'],
    ['a shape and a kind', 'root', 'app'],
  ])('fails when %s in one layer ship the same whole file', (_n, a, b) => {
    expect(() =>
      buildCatalog([t(0, a, 'CLAUDE.md'), t(0, b, 'CLAUDE.md')], one),
    ).toThrow(
      `CLAUDE.md is shipped twice: by L0: templates/${a}/CLAUDE.md and by L0: templates/${b}/CLAUDE.md`,
    );
  });

  it('lets several folders of a layer ship the same seeded file', () => {
    const [found] = buildCatalog(
      [t(0, 'library', 'tsconfig.json'), t(0, 'base', 'tsconfig.json')],
      one,
    );
    expect(found.templates.map((x) => x.folder)).toEqual(['base', 'library']);
  });

  it('fails when a later layer ships a seeded file an earlier one ships', () => {
    expect(() =>
      buildCatalog(
        [t(0, 'base', 'tsconfig.json'), t(1, 'library', 'tsconfig.json')],
        two(),
      ),
    ).toThrow('list it in replaces');
  });

  it('fails when a later layer ships a whole file it does not list in replaces', () => {
    expect(() =>
      buildCatalog(
        [t(0, 'base', 'CLAUDE.md'), t(1, 'base', 'CLAUDE.md')],
        two(),
      ),
    ).toThrow(
      'L1: templates/base/CLAUDE.md ships CLAUDE.md, which L0: templates/base/CLAUDE.md already ships; list it in replaces to replace it',
    );
  });

  it('lets a later layer replace a whole file it lists, from any folder', () => {
    const catalog = buildCatalog(
      [t(0, 'base', 'CLAUDE.md'), t(1, 'service', 'CLAUDE.md')],
      two(['CLAUDE.md']),
    );
    expect(catalog[0].templates.map((x) => x.layer)).toEqual([0, 1]);
  });

  it('still fails when a replacing layer ships the file twice itself', () => {
    expect(() =>
      buildCatalog(
        [
          t(0, 'base', 'CLAUDE.md'),
          t(1, 'base', 'CLAUDE.md'),
          t(1, 'library', 'CLAUDE.md'),
        ],
        two(['CLAUDE.md']),
      ),
    ).toThrow('CLAUDE.md is shipped twice: by L1');
  });

  it.each([
    ['a file no layer ships', [t(1, 'base', 'x')], 'nope'],
    ['a file only it ships', [t(1, 'base', 'x')], 'x'],
    ['a file it does not ship', [t(0, 'base', 'x')], 'x'],
    [
      'a managed block',
      [t(0, 'base', '.gitignore'), t(1, 'base', '.gitignore')],
      '.gitignore',
    ],
  ])('fails when replaces names %s', (_n, templates, dest) => {
    expect(() => buildCatalog(templates, two([dest]))).toThrow(
      `L1 replaces ${dest}, but it must ship ${dest} itself and replace a whole file an earlier layer ships`,
    );
  });

  it('composes managed blocks, keys and merged JSON from several folders', () => {
    const catalog = buildCatalog(
      [
        t(0, 'base', 'package.json', '{"scripts":{"a":"x"}}'),
        t(1, 'base', 'package.json', '{"scriptDefaults":{"b":"y"}}'),
        t(0, 'base', '.vscode/settings.json', '{"a":1}'),
        t(1, 'base', '.vscode/settings.json', '{"a":2, // c\n}'),
      ],
      two(),
    );
    expect(catalog.map((d) => d.templates.length)).toEqual([2, 2]);
  });

  it('fails when package.json templates name a script twice', () => {
    expect(() =>
      buildCatalog(
        [
          t(0, 'base', 'package.json', '{"scripts":{"a":"x"}}'),
          t(0, 'library', 'package.json', '{"scripts":{"a":"y"}}'),
        ],
        one,
      ),
    ).toThrow('script "a" is already named by another template');
  });

  it.each<[Folder, Folder, boolean]>([
    ['root', 'workspaces', true],
    ['root-library', 'workspaces', true],
    ['root', 'root-library', false],
    ['workspaces', 'workspaces-library', false],
    ['base', 'workspaces', false],
  ])('a script named in both %s and %s: allowed is %s', (a, b, allowed) => {
    const build = () =>
      buildCatalog(
        [
          t(0, a, 'package.json', '{"scripts":{"a":"x"}}'),
          t(0, b, 'package.json', '{"scripts":{"a":"y"}}'),
        ],
        one,
      );
    const outcome = (() => {
      try {
        build();
        return 'built';
      } catch (error) {
        return String(error);
      }
    })();
    expect(outcome).toMatch(
      allowed ? /^built$/ : /already named by another template$/,
    );
  });

  it('fails on a merged JSON template that does not parse', () => {
    expect(() =>
      buildCatalog([t(0, 'base', '.vscode/x.json', '{')], one),
    ).toThrow(/^L0: templates\/base\/\.vscode\/x\.json: invalid JSON/);
  });
});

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
