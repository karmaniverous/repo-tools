import { describe, expect, it } from 'vitest';

import { checkTarballFiles, defaultForbidden } from './tarball.ts';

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
      ),
    ).toEqual([]);
  });

  it('reports an empty dist alone, before the files it would make missing', () => {
    expect(
      checkTarballFiles(
        ['package.json', 'x.local'],
        ['dist/index.js'],
        defaultForbidden,
      ),
    ).toEqual(['dist is empty: build before the pack check']);
  });

  it('reports each named file that is not packed', () => {
    expect(
      checkTarballFiles(
        packed,
        ['dist/index.js', 'dist/cli.js', 'lib/x.js'],
        [],
      ),
    ).toEqual([
      'the manifest names dist/cli.js, which is not packed',
      'the manifest names lib/x.js, which is not packed',
    ]);
  });

  it('matches an exports wildcard across folders, as Node does', () => {
    const files = ['presets/a/b.json', 'presets(1)/c.json'];
    expect(checkTarballFiles(files, ['presets/*.json'], [])).toEqual([]);
    expect(checkTarballFiles(files, ['presets(1)/*.json'], [])).toEqual([]);
    expect(checkTarballFiles(files, ['presets/*.yml'], [])).toEqual([
      'the manifest names presets/*.yml, which is not packed',
    ]);
  });

  it('reports *.local files at any depth, dotfiles included, and the repo patterns', () => {
    expect(
      checkTarballFiles(
        [...packed, '.env.local', 'dist/config.local', 'dist/secret.pem'],
        [],
        [...defaultForbidden, '**/*.pem'],
      ),
    ).toEqual([
      '.env.local is packed but forbidden',
      'dist/config.local is packed but forbidden',
      'dist/secret.pem is packed but forbidden',
    ]);
  });
});
