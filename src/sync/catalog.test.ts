import { describe, expect, it } from 'vitest';

import { layer, one, t, two } from '../testing/catalog.ts';
import { buildCatalog } from './catalog.ts';
import type { Folder } from './folders.ts';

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

  it('takes a seeded file from the later layer, from any folder, unlisted', () => {
    const [found] = buildCatalog(
      [t(1, 'base', 'tsconfig.json'), t(0, 'library', 'tsconfig.json')],
      two(),
    );
    expect(found.templates.map((x) => x.layer)).toEqual([0, 1]);
  });

  const seeding = (...seeds: string[]) => [
    layer('L0'),
    { ...layer('L1'), seeds },
  ];

  it('seeds the whole files a layer lists, from several folders too', () => {
    const catalog = buildCatalog(
      [t(1, 'base', 'app.yml'), t(1, 'app', 'app.yml'), t(1, 'base', 'b.yml')],
      seeding('app.yml'),
    );
    expect(catalog.map((d) => d.ownership)).toEqual(['seeded', 'whole']);
  });

  it.each([
    ['a file no layer ships', [t(1, 'base', 'x')], 'nope'],
    ['a file another layer ships', [t(0, 'base', 'x'), t(1, 'base', 'x')], 'x'],
    ['a file already seeded', [t(1, 'base', 'tsconfig.json')], 'tsconfig.json'],
    ['a managed block', [t(1, 'base', '.gitignore')], '.gitignore'],
  ])('fails when seeds names %s', (_n, templates, dest) => {
    expect(() => buildCatalog(templates, seeding(dest))).toThrow(
      `L1 seeds ${dest}, but it must ship ${dest} itself, as a whole file no earlier layer keeps in sync`,
    );
  });

  it.each([[[]], [['x']]])(
    'takes a file a layer seeds from a later layer, whose seeds are %j',
    (seeds) => {
      const [found] = buildCatalog(
        [t(1, 'base', 'x'), t(2, 'base', 'x')],
        [...seeding('x'), { ...layer('L2'), seeds }],
      );
      expect(found.ownership).toBe('seeded');
      expect(found.templates.at(-1)?.layer).toBe(2);
    },
  );

  const scripted = (names: string[], later: string) => () =>
    buildCatalog(
      [
        t(0, 'root', 'package.json', '{"scripts":{"a":"x"}}'),
        t(1, 'base', 'package.json', later, names),
      ],
      [layer('L0'), { ...layer('L1'), replacesScripts: names }],
    );

  it.each(['{"scripts":{"a":"y"}}', '{"scripts":{"a":null}}'])(
    'lets a later layer replace or drop a script it lists: %s',
    (later) => {
      expect(scripted(['a'], later)).not.toThrow();
    },
  );

  it.each([
    ['its layer does not name', ['a'], '{}'],
    ['no earlier layer names', ['b'], '{"scripts":{"b":"y"}}'],
  ])('fails when replacesScripts lists one %s', (_n, names, later) => {
    expect(scripted(names, later)).toThrow(
      `L1 replaces the script "${names[0]}", but it must name it itself and replace one an earlier layer names`,
    );
  });

  it('checks a package’s spelled-out package.json with the package folders’', () => {
    const replacing = (names: string[]) => () =>
      buildCatalog(
        [
          t(0, 'package', '<package>/package.json', '{"scripts":{"a":"x"}}'),
          t(
            1,
            'service',
            'packages/service/package.json',
            '{"scripts":{"a":"y"}}',
            names,
          ),
        ],
        [layer('L0'), { ...layer('L1'), replacesScripts: names }],
      );
    expect(replacing(['a'])).not.toThrow();
    expect(replacing([])).toThrow('list it in replacesScripts');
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
