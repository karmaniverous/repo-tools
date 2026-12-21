import { describe, expect, it } from 'vitest';

import { type PackManifest, packTargets } from './targets.ts';

const targets = (manifest: Omit<PackManifest, 'name'>) =>
  packTargets({ name: '@scope/pkg', ...manifest });

describe('packTargets', () => {
  it('reads exports subpaths: runtime file by condition, types, and every target', () => {
    expect(
      targets({
        exports: {
          '.': { types: './dist/index.d.ts', default: './dist/index.js' },
          './cli': {
            types: './dist/cli.d.ts',
            require: './dist/cli.cjs',
            import: './dist/cli.mjs',
          },
          './data.json': './data.json',
          './presets/*.json': './presets/*.json',
          './features/*': './dist/features/*.js',
          './types-only': { types: './dist/t.d.ts' },
          './package.json': './package.json',
          './gone': null,
        },
      }),
    ).toEqual({
      files: [
        'dist/index.d.ts',
        'dist/index.js',
        'dist/cli.d.ts',
        'dist/cli.cjs',
        'dist/cli.mjs',
        'data.json',
        'presets/*.json',
        'dist/features/*.js',
        'dist/t.d.ts',
        'package.json',
      ],
      entries: [
        {
          specifier: '@scope/pkg',
          runtime: { file: 'dist/index.js', loader: 'import' },
          types: true,
        },
        {
          specifier: '@scope/pkg/cli',
          runtime: { file: 'dist/cli.mjs', loader: 'import' },
          types: true,
        },
        { specifier: '@scope/pkg/types-only', types: true },
      ],
      bins: {},
    });
  });

  it('reads nested conditions, and a string or condition-only export as the root subpath', () => {
    expect(
      targets({
        exports: { browser: './b.js', node: { import: './a.mjs' } },
      }).entries,
    ).toEqual([
      {
        specifier: '@scope/pkg',
        runtime: { file: 'a.mjs', loader: 'import' },
        types: false,
      },
    ]);
    expect(targets({ exports: './index.js', types: './index.d.ts' })).toEqual({
      files: ['index.d.ts', 'index.js'],
      entries: [
        {
          specifier: '@scope/pkg',
          runtime: { file: 'index.js', loader: 'import' },
          types: true,
        },
      ],
      bins: {},
    });
    expect(targets({ exports: ['./x.js'] }).entries).toEqual([
      {
        specifier: '@scope/pkg',
        runtime: { file: 'x.js', loader: 'import' },
        types: false,
      },
    ]);
  });

  it('loads an entry only require reaches with require, and prefers what import reaches', () => {
    expect(
      targets({
        exports: {
          '.': { require: './dist/index.cjs' },
          './both': { require: './b.cjs', default: './b.mjs' },
        },
      }).entries,
    ).toEqual([
      {
        specifier: '@scope/pkg',
        runtime: { file: 'dist/index.cjs', loader: 'require' },
        types: false,
      },
      {
        specifier: '@scope/pkg/both',
        runtime: { file: 'b.mjs', loader: 'import' },
        types: false,
      },
    ]);
  });

  it('falls back to main and types when there are no exports', () => {
    expect(
      targets({ main: './lib/index.js', typings: 'lib/index.d.ts' }),
    ).toEqual({
      files: ['lib/index.js', 'lib/index.d.ts'],
      entries: [
        {
          specifier: '@scope/pkg',
          runtime: { file: 'lib/index.js', loader: 'import' },
          types: true,
        },
      ],
      bins: {},
    });
    expect(targets({ types: 'index.d.ts' }).entries).toEqual([
      { specifier: '@scope/pkg', types: true },
    ]);
    expect(targets({ main: 'index.js' }).entries).toEqual([
      {
        specifier: '@scope/pkg',
        runtime: { file: 'index.js', loader: 'import' },
        types: false,
      },
    ]);
    expect(targets({})).toEqual({ files: [], entries: [], bins: {} });
  });

  it('names a string bin after the unscoped package, and keeps a bin map', () => {
    expect(targets({ bin: './dist/cli.js' }).bins).toEqual({
      pkg: 'dist/cli.js',
    });
    expect(
      targets({ bin: { one: './one.js', two: 'two.js' }, module: 'm.js' }),
    ).toEqual({
      files: ['m.js', 'one.js', 'two.js'],
      entries: [],
      bins: { one: 'one.js', two: 'two.js' },
    });
  });
});
