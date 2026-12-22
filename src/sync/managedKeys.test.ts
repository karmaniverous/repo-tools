import { describe, expect, it } from 'vitest';

import { composePackageTemplate, planManagedKeys } from './managedKeys.ts';

const part = (source: string, value: unknown) => ({
  source,
  content: JSON.stringify(value),
});

describe('composePackageTemplate', () => {
  it('joins the parts, filling in empty maps', () => {
    expect(
      composePackageTemplate([
        part('a', { scripts: { lint: 'eslint .' } }),
        part('b', { scriptDefaults: { test: 'vitest run' } }),
      ]),
    ).toEqual({
      scripts: { lint: 'eslint .' },
      scriptDefaults: { test: 'vitest run' },
    });
  });

  it.each([
    [
      'across parts',
      [
        part('a', { scripts: { lint: 'x' } }),
        part('b', { scriptDefaults: { lint: 'y' } }),
      ],
      'b: script "lint" is already named by another template',
    ],
    [
      'in both maps of one part',
      [part('a', { scripts: { lint: 'x' }, scriptDefaults: { lint: 'y' } })],
      'a: script "lint" is already named by another template',
    ],
  ])('fails on a script named twice %s', (_name, parts, message) => {
    expect(() => composePackageTemplate(parts)).toThrow(message);
  });

  it.each([
    ['an unknown key', { name: 'x' }],
    ['a non-string script', { scripts: { lint: 1 } }],
  ])('fails on %s, naming the template', (_name, value) => {
    expect(() =>
      composePackageTemplate([part('base/package.json', value)]),
    ).toThrow(/^base\/package\.json: /);
  });

  it('fails on invalid JSON, naming the template', () => {
    expect(() =>
      composePackageTemplate([{ source: 't', content: '{' }]),
    ).toThrow(/^t: invalid JSON/);
  });
});

const template = {
  scripts: { lint: 'eslint .' },
  scriptDefaults: { test: 'vitest run' },
};

describe('planManagedKeys', () => {
  it('adds missing scripts after the repo’s own and keeps every other key', () => {
    const plan = planManagedKeys(
      'package.json',
      JSON.stringify({ name: 'x', scripts: { build: 'rollup' } }),
      template,
    );
    expect(plan.current).toBe('"lint": (missing)\n"test": (missing)');
    expect(plan.expected).toBe('"lint": "eslint ."\n"test": "vitest run"');
    expect(plan.next).toEqual({
      name: 'x',
      scripts: { build: 'rollup', lint: 'eslint .', test: 'vitest run' },
    });
  });

  it('replaces a changed canonical script in place and keeps a repo’s default', () => {
    const plan = planManagedKeys(
      'package.json',
      JSON.stringify({ scripts: { lint: 'old', b: 'x', test: 'jest' } }),
      template,
    );
    expect(plan.current).toBe('"lint": "old"\n"test": "jest"');
    expect(plan.expected).toBe('"lint": "eslint ."\n"test": "jest"');
    expect(Object.entries(plan.next.scripts as object)).toEqual([
      ['lint', 'eslint .'],
      ['b', 'x'],
      ['test', 'jest'],
    ]);
  });

  it('matches when every managed script is as it should be', () => {
    const plan = planManagedKeys(
      'package.json',
      JSON.stringify({ scripts: { lint: 'eslint .', test: 'jest' } }),
      template,
    );
    expect(plan.current).toBe(plan.expected);
  });

  const ownTemplate = {
    scripts: { verify: 'tool verify', lint: 'eslint .' },
    scriptDefaults: { test: 'vitest run' },
  };
  const map = { bin: { tool: 'cli.js' } };
  const scoped = { name: '@scope/tool', bin: 'cli.js' };

  it.each([
    [
      'a bin map, run from source',
      map,
      'tsx src/cli.ts verify',
      'tsx src/cli.ts verify',
    ],
    [
      'a scoped bin string, run from source',
      scoped,
      'tsx src/cli.ts verify',
      'tsx src/cli.ts verify',
    ],
    ['its own command, other arguments', map, 'echo ok', 'tool verify'],
    // an ending check only: the package that provides the command is trusted
    [
      'its own command, same arguments, any runner',
      map,
      'echo  verify',
      'echo  verify',
    ],
    [
      'its own command, the arguments only as a word inside',
      map,
      'tsx verify.ts',
      'tool verify',
    ],
    ['its own command, missing', map, undefined, 'tool verify'],
    [
      'its own command, a trailing tab',
      map,
      'tsx src/cli.ts verify\t',
      'tsx src/cli.ts verify\t',
    ],
    ['its own command, only the arguments', map, 'verify', 'tool verify'],
    ['its own command, an empty value', map, '', 'tool verify'],
    ['no bin', {}, 'tsx src/cli.ts verify', 'tool verify'],
    [
      'a bin string with no name',
      { bin: 'cli.js' },
      'tsx src/cli.ts verify',
      'tool verify',
    ],
  ])(
    'keeps a canonical script run through the package’s own command only with the same arguments: %s',
    (_case, fields, verify, expected) => {
      const plan = planManagedKeys(
        'package.json',
        JSON.stringify({
          ...fields,
          scripts: {
            ...(verify === undefined ? {} : { verify }),
            lint: 'old',
            test: 'jest',
          },
        }),
        ownTemplate,
      );
      expect(plan.expected).toBe(
        `"verify": ${JSON.stringify(expected)}\n"lint": "eslint ."\n"test": "jest"`,
      );
    },
  );

  it.each([
    ['no arguments, run from source', 'tool', 'tsx src/cli.ts', 'tool'],
    ['no arguments, an empty value', 'tool', '', 'tool'],
    ['no arguments, a blank value', 'tool', '  ', 'tool'],
    [
      'spaced-out template, run from source',
      '  tool   serve ',
      'tsx src/cli.ts serve',
      'tsx src/cli.ts serve',
    ],
  ])(
    'compares an own-command script by its words: %s',
    (_case, template, serve, expected) => {
      const plan = planManagedKeys(
        'package.json',
        JSON.stringify({ ...map, scripts: { serve } }),
        { scripts: { serve: template }, scriptDefaults: {} },
      );
      expect(plan.expected).toBe(`"serve": ${JSON.stringify(expected)}`);
    },
  );

  it.each([
    ['not an object', '[]'],
    ['non-string scripts', '{"scripts":{"a":1}}'],
  ])('fails on a manifest that is %s, naming it', (_name, text) => {
    expect(() =>
      planManagedKeys('packages/a/package.json', text, template),
    ).toThrow(/^packages\/a\/package\.json( scripts)?: /);
  });
});
