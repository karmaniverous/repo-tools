import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { jsonView, parseJson, printJson } from './json.ts';

const repo = useTempRepos();

describe('parseJson', () => {
  it('parses strict JSON', () => {
    expect(parseJson('{"a":[1]}', 'x')).toEqual({ a: [1] });
  });

  it('allows comments and trailing commas only when asked', () => {
    const text = '{\n  // mine\n  "a": 1,\n}';
    expect(parseJson(text, 'x', true)).toEqual({ a: 1 });
    expect(() => parseJson(text, '.vscode/x.json')).toThrow(
      /^\.vscode\/x\.json: invalid JSON \(\w+ at offset \d+\)$/,
    );
  });

  it('rejects a trailing comma in strict JSON', () => {
    expect(() => parseJson('{"a":1,}', 'x')).toThrow(/^x: invalid JSON/);
  });

  it('fails on empty content', () => {
    expect(() => parseJson('', 'x', true)).toThrow(/^x: invalid JSON/);
  });
});

describe('jsonView', () => {
  it('ignores key order all the way down', () => {
    expect(jsonView({ b: [{ d: 1, c: 2 }], a: null })).toBe(
      jsonView({ a: null, b: [{ c: 2, d: 1 }] }),
    );
  });
});

describe('printJson', () => {
  it('prints with the repo’s Prettier config', async () => {
    const root = await repo({
      'package.json': { prettier: { useTabs: true } },
    });
    expect(
      await printJson({ a: ['x'], b: { c: 1 } }, join(root, 'x.json')),
    ).toBe('{\n\t"a": ["x"],\n\t"b": {\n\t\t"c": 1\n\t}\n}\n');
  });
});
