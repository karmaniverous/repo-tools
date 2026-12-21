import { describe, expect, it } from 'vitest';

import { checkTarballFiles, defaultForbidden, shipsDist } from './tarball.ts';

const packed = [
  'package.json',
  'dist/index.js',
  'dist/index.d.ts',
  'README.md',
];

describe('checkTarballFiles', () => {
  it('passes when every named file is packed and nothing is forbidden', () => {
    expect(
      checkTarballFiles(
        packed,
        ['dist/index.js', 'dist/index.d.ts'],
        defaultForbidden,
        true,
      ),
    ).toEqual([]);
  });

  it('reports an empty dist once, in place of the dist files it makes missing, beside the other problems', () => {
    expect(
      checkTarballFiles(
        ['package.json', 'x.local'],
        ['dist/index.js', 'lib/other.js'],
        defaultForbidden,
        false,
      ),
    ).toEqual([
      'dist is empty: build before the pack check',
      'the manifest names lib/other.js, which is not packed',
      'x.local is packed but forbidden',
    ]);
  });

  it('reports an empty dist that files ships even when no entry names it', () => {
    expect(checkTarballFiles(['package.json'], [], [], true)).toEqual([
      'dist is empty: build before the pack check',
    ]);
    expect(checkTarballFiles(['package.json'], [], [], false)).toEqual([]);
  });

  it('reports each named file that is not packed', () => {
    expect(
      checkTarballFiles(
        packed,
        ['dist/index.js', 'dist/cli.js', 'lib/x.js'],
        [],
        true,
      ),
    ).toEqual([
      'the manifest names dist/cli.js, which is not packed',
      'the manifest names lib/x.js, which is not packed',
    ]);
  });

  it('matches an exports wildcard across folders, as Node does', () => {
    const files = ['presets/a/b.json', 'presets(1)/c.json'];
    expect(checkTarballFiles(files, ['presets/*.json'], [], false)).toEqual([]);
    expect(checkTarballFiles(files, ['presets(1)/*.json'], [], false)).toEqual(
      [],
    );
    expect(checkTarballFiles(files, ['presets/*.yml'], [], false)).toEqual([
      'the manifest names presets/*.yml, which is not packed',
    ]);
  });

  it('reports *.local files at any depth, dotfiles included, and the repo patterns', () => {
    expect(
      checkTarballFiles(
        [...packed, '.env.local', 'dist/config.local', 'dist/secret.pem'],
        [],
        [...defaultForbidden, '**/*.pem'],
        true,
      ),
    ).toEqual([
      '.env.local is packed but forbidden',
      'dist/config.local is packed but forbidden',
      'dist/secret.pem is packed but forbidden',
    ]);
  });
});

describe('shipsDist', () => {
  it.each([
    [['dist'], true],
    [['./dist/'], true],
    [['dist/**/*.js'], true],
    [['README.md', 'dist'], true],
    [['distribution'], false],
    [['lib/dist'], false],
    [[], false],
    [undefined, false],
  ] as const)('files %j: %s', (files, expected) => {
    expect(shipsDist(files)).toBe(expected);
  });
});
