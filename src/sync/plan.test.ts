import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import type { Destination } from './catalog.ts';
import type { Ownership } from './ownership.ts';
import { planDestination } from './plan.ts';

const repo = useTempRepos();

const destination = (
  dest: string,
  ownership: Ownership,
  ...contents: string[]
): Destination => ({
  dest,
  ownership,
  replacedBy: [],
  templates: contents.map((content, i) => ({
    layer: 0,
    replacesScripts: [],
    folder: 'base',
    source: `t${String(i)}`,
    dest,
    content,
  })),
});

const pathIn = async (name: string) => join(await repo({}), name);

describe('planDestination', () => {
  it('owns all of a whole file', async () => {
    expect(
      await planDestination(destination('X', 'whole', 'new\n'), 'old\n', '/x'),
    ).toEqual({ current: 'old\n', expected: 'new\n', next: 'new\n' });
  });

  it.each([
    [
      'writes a missing seeded file',
      undefined,
      { current: undefined, expected: 't\n', next: 't\n' },
    ],
    [
      'keeps an existing seeded file as it is',
      'mine\n',
      { current: 'mine\n', expected: 'mine\n', next: 'mine\n' },
    ],
  ])('%s', async (_name, existing, plan) => {
    expect(
      await planDestination(
        destination('tsconfig.json', 'seeded', 't\n'),
        existing,
        '/x',
      ),
    ).toEqual(plan);
  });

  it('composes a managed block and settles after a write', async () => {
    const d = destination('.gitignore', 'managed-block', '\na/\n', 'b/\n');
    const first = await planDestination(d, undefined, '/x');
    expect(first?.current).toBeUndefined();
    const again = await planDestination(d, first?.next, '/x');
    expect(again?.current).toBe(again?.expected);
  });

  it('turns a file it once synced whole into a block, keeping the lines added to it', async () => {
    const d = destination(
      '.gitattributes',
      'managed-block',
      '# all\n* text=auto eol=lf\n',
      '*.sh text\n',
    );
    const block = [
      '# --- repo-tools: managed block start (do not edit) ---',
      '# all',
      '* text=auto eol=lf',
      '*.sh text',
      '# --- repo-tools: managed block end ---',
      '',
    ].join('\n');
    const whole = '# all\n* text=auto eol=lf\n';
    expect((await planDestination(d, whole, '/x'))?.next).toBe(block);
    const own = 'dist/** linguist-generated=true\n';
    expect((await planDestination(d, whole + own, '/x'))?.next).toBe(
      `${block}\n${own}`,
    );
    const written = `${block}\n${whole}`;
    expect((await planDestination(d, written, '/x'))?.next).toBe(written);
  });

  it('leaves a missing package.json to the repo', async () => {
    expect(
      await planDestination(
        destination('package.json', 'managed-keys', '{}'),
        undefined,
        '/x',
      ),
    ).toBeUndefined();
  });

  it('prints a package.json through Prettier, keeping its key order', async () => {
    const path = await pathIn('package.json');
    const plan = await planDestination(
      destination(
        'package.json',
        'managed-keys',
        '{"scripts":{"lint":"eslint ."}}',
      ),
      '{"name":"x","scripts":{},"version":"1.0.0"}',
      path,
    );
    expect(plan?.next).toBe(
      '{\n  "name": "x",\n  "scripts": {\n    "lint": "eslint ."\n  },\n  "version": "1.0.0"\n}\n',
    );
  });

  it('merges JSON templates in order, the later one winning', async () => {
    const path = await pathIn('settings.json');
    const plan = await planDestination(
      destination(
        '.vscode/settings.json',
        'merged-json',
        '{"a":1,"b":1}',
        '{"a":2}',
      ),
      undefined,
      path,
    );
    expect(plan?.next).toBe('{\n  "a": 2,\n  "b": 1\n}\n');
  });

  it('replaces a repo JSON file that is not an object', async () => {
    const path = await pathIn('settings.json');
    const plan = await planDestination(
      destination('.vscode/settings.json', 'merged-json', '{"a":1}'),
      '[1]\n',
      path,
    );
    expect(plan?.next).toBe('{\n  "a": 1\n}\n');
  });

  it('edits merged JSON in place, settling after a write', async () => {
    const path = await pathIn('settings.json');
    const d = destination('.vscode/settings.json', 'merged-json', '{"a":1}');
    const existing = '{\n  // keep\n  "a": 0, // why\n  "mine": true\n}\n';
    const plan = await planDestination(d, existing, path);
    expect(plan?.next).toBe(
      '{\n  // keep\n  "a": 1, // why\n  "mine": true\n}\n',
    );
    const again = await planDestination(d, plan?.next, path);
    expect(again?.current).toBe(again?.expected);
  });

  it('leaves an unchanged key as it is, comments inside it too', async () => {
    const path = await pathIn('settings.json');
    const plan = await planDestination(
      destination(
        '.vscode/settings.json',
        'merged-json',
        '{"a":1,"o":{"x":1}}',
      ),
      '{\n  "a": 0,\n  "o": {\n    // inner\n    "x": 1\n  }\n}\n',
      path,
    );
    expect(plan?.next).toBe(
      '{\n  "a": 1,\n  "o": {\n    // inner\n    "x": 1\n  }\n}\n',
    );
  });

  it('keeps a comment inside a nested object it adds a key to', async () => {
    const path = await pathIn('settings.json');
    const plan = await planDestination(
      destination(
        '.vscode/settings.json',
        'merged-json',
        '{"[ts]":{"fmt":"p"}}',
      ),
      '{\n  "[ts]": {\n    // keep: team choice\n    "tabSize": 4\n  }\n}\n',
      path,
    );
    expect(plan?.next).toBe(
      '{\n  "[ts]": {\n    "fmt": "p",\n    // keep: team choice\n    "tabSize": 4\n  }\n}\n',
    );
  });

  it.each([
    [
      'keeps an end-of-line comment on the key it annotates',
      '{"[ts]":{"fmt":"p"}}',
      '{\n  "[ts]": {\n    "tabSize": 4 // team choice\n  }\n}\n',
      '{\n  "[ts]": {\n    "fmt": "p",\n    "tabSize": 4 // team choice\n  }\n}\n',
    ],
    [
      'adds several keys in the template order',
      '{"b":1,"c":2}',
      '{\n  "x": 1 // about x\n}\n',
      '{\n  "b": 1,\n  "c": 2,\n  "x": 1 // about x\n}\n',
    ],
    [
      'moves an opening-brace comment onto the last added key',
      '{"a":1,"b":2}',
      '{ // top\n  "x": 1\n}\n',
      '{\n  "a": 1,\n  "b": 2, // top\n  "x": 1\n}\n',
    ],
    [
      'keeps a comment inside an unchanged array',
      '{"a":1,"list":["x"]}',
      '{\n  "a": 0,\n  "list": [\n    // why\n    "x"\n  ]\n}\n',
      '{\n  "a": 1,\n  "list": [\n    // why\n    "x"\n  ]\n}\n',
    ],
    [
      'replaces a value that becomes an object',
      '{"o":{"a":1}}',
      '{ "o": 1 }\n',
      '{\n  "o": {\n    "a": 1\n  }\n}\n',
    ],
  ])('%s', async (_name, template, existing, next) => {
    const path = await pathIn('settings.json');
    const plan = await planDestination(
      destination('.vscode/settings.json', 'merged-json', template),
      existing,
      path,
    );
    expect(plan?.next).toBe(next);
  });
});
