import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { defineExtension, layersOf, repoToolsLayer } from './extension.ts';

const templates = join(process.cwd(), 'fixtures');

describe('defineExtension', () => {
  it('fills in everything it leaves out', () => {
    expect(defineExtension({ name: 'x', templates })).toEqual({
      name: 'x',
      templates,
      replaces: [],
      replacesScripts: [],
      seeds: [],
      tokens: {},
    });
  });

  it.each([
    ['a relative templates path', { name: 'x', templates: 'templates' }],
    ['an empty name', { name: '', templates }],
    ['a bad token name', { name: 'x', templates, tokens: { 'a-b': '1' } }],
  ])('rejects %s', (_name, input) => {
    expect(() => defineExtension(input)).toThrow();
  });
});

describe('repoToolsLayer', () => {
  it('reads the package’s own templates folder with the documented tokens', () => {
    const layer = repoToolsLayer();
    expect(layer.name).toBe('@karmaniverous/repo-tools');
    expect(existsSync(join(layer.templates, 'base'))).toBe(true);
    expect(layer.tokens).toEqual({ ciMajor: '1' });
  });
});

describe('layersOf', () => {
  it('puts repo-tools first, then each extension in order', () => {
    const layers = layersOf([
      { name: 'a', templates },
      { name: 'b', templates, tokens: { b: '1' } },
    ]);
    expect(layers.map((l) => l.name)).toEqual([
      '@karmaniverous/repo-tools',
      'a',
      'b',
    ]);
  });

  it('fails when an extension redefines a token', () => {
    expect(() =>
      layersOf([{ name: 'a', templates, tokens: { ciMajor: '9' } }]),
    ).toThrow(
      'a redefines token {{ciMajor}}, which @karmaniverous/repo-tools defines',
    );
  });
});
