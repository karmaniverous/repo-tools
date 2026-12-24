import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { testLayer } from '../testing/layer.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { discoverTemplates, toLf } from './discover.ts';

const repo = useTempRepos();

describe('discoverTemplates', () => {
  it('maps every file to its folder and destination, rendering tokens', async () => {
    const root = await repo({
      'templates/base/gitignore': 'dist/\r\n',
      'templates/base/.github/workflows/ci.yml':
        'uses: x@v{{ciMajor}} # ${{ github.ref }}\n',
      'templates/library/.prettierignore': 'docs\n',
    });
    expect(await discoverTemplates([testLayer(root)])).toEqual([
      {
        layer: 0,
        replacesScripts: [],
        folder: 'base',
        source: 'test: templates/base/.github/workflows/ci.yml',
        dest: '.github/workflows/ci.yml',
        content: 'uses: x@v1 # ${{ github.ref }}\n',
      },
      {
        layer: 0,
        replacesScripts: [],
        folder: 'base',
        source: 'test: templates/base/gitignore',
        dest: '.gitignore',
        content: 'dist/\n',
      },
      {
        layer: 0,
        replacesScripts: [],
        folder: 'library',
        source: 'test: templates/library/.prettierignore',
        dest: '.prettierignore',
        content: 'docs\n',
      },
    ]);
  });

  it('puts a package folder’s files in every package, its root still to be placed', async () => {
    const root = await repo({
      'templates/package/gitignore': '{{packageRoot}} {{ciMajor}}\n',
    });
    expect(
      (await discoverTemplates([testLayer(root)])).map((t) => [
        t.dest,
        t.content,
      ]),
    ).toEqual([['<package>/.gitignore', '{{packageRoot}} 1\n']]);
  });

  it('leaves the packages to ignore to be placed, in the folders of a repo with workspaces', async () => {
    const root = await repo({
      'templates/workspaces-library/x': '{{ignorePackages}}',
    });
    const [found] = await discoverTemplates([testLayer(root)]);
    expect(found.content).toBe('{{ignorePackages}}');
  });

  it.each([
    ['packageRoot', 'base'],
    ['packageRoot', 'workspaces'],
    ['ignorePackages', 'base'],
    ['ignorePackages', 'root'],
    ['ignorePackages', 'package'],
  ])('knows no {{%s}} in %s', async (token, folder) => {
    const root = await repo({ [`templates/${folder}/x`]: `{{${token}}}` });
    await expect(discoverTemplates([testLayer(root)])).rejects.toThrow(
      `unknown token {{${token}}}`,
    );
  });

  it('numbers layers and gives every layer every layer’s tokens', async () => {
    const a = await repo({ 'templates/base/a': '{{fromB}}' });
    const b = await repo({ 'templates/base/b': '{{ciMajor}}' });
    const found = await discoverTemplates([
      testLayer(a, { name: 'a' }),
      testLayer(b, { name: 'b', tokens: { fromB: 'B' } }),
    ]);
    expect(found.map((t) => [t.layer, t.dest, t.content])).toEqual([
      [0, 'a', 'B'],
      [1, 'b', '1'],
    ]);
  });

  it('ships nothing when repo-tools has no templates folder', async () => {
    const root = await repo({});
    expect(await discoverTemplates([testLayer(root)])).toEqual([]);
  });

  it('fails when an extension’s templates folder is missing', async () => {
    const root = await repo({});
    const missing = join(root, 'nope');
    await expect(
      discoverTemplates([
        testLayer(root),
        testLayer(root, { name: 'ext', templates: missing, tokens: {} }),
      ]),
    ).rejects.toThrow(`ext: no templates folder at ${missing}`);
  });

  it.each([
    ['an unknown folder', 'templates/other/x'],
    ['a file directly under templates', 'templates/x'],
    ['a file under templates named like a folder', 'templates/baseX'],
  ])('fails on %s', async (_name, path) => {
    const root = await repo({ [path]: '' });
    await expect(discoverTemplates([testLayer(root)])).rejects.toThrow(
      /a template must sit in one of the folders base, root, workspaces, library, service, app, api, release, root-library, workspaces-library, root-release, root-app, root-api, workspaces-api, package, package-library, package-api$/,
    );
  });

  it('fails on an unknown token, naming the template', async () => {
    const root = await repo({ 'templates/base/x': '{{nope}}' });
    await expect(discoverTemplates([testLayer(root)])).rejects.toThrow(
      'test: templates/base/x: unknown token {{nope}}',
    );
  });

  it('reads the folder the layer names', async () => {
    const root = await repo({ 'elsewhere/base/x': 'y' });
    const found = await discoverTemplates([
      testLayer(root, { templates: join(root, 'elsewhere') }),
    ]);
    expect(found.map((t) => t.dest)).toEqual(['x']);
  });
});

describe('toLf', () => {
  it('turns CRLF into LF and leaves a lone CR', () => {
    expect(toLf('a\r\nb\rc\n')).toBe('a\nb\rc\n');
  });
});
