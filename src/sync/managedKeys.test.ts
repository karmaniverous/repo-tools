import { describe, expect, it } from 'vitest';

import { composePackageTemplate, planManagedKeys } from './managedKeys.ts';

const part = (
  source: string,
  value: unknown,
  layer = 0,
  replacesScripts: string[] = [],
) => ({ source, content: JSON.stringify(value), layer, replacesScripts });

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

  const base = part('a', {
    scripts: { lint: 'x', release: 'theirs' },
    scriptDefaults: { test: 'vitest run' },
  });

  it('lets a later layer replace, move and drop the scripts it lists', () => {
    expect(
      composePackageTemplate([
        base,
        part(
          'b',
          {
            scripts: { release: 'mine', lint: null, test: 'jest' },
          },
          1,
          ['release', 'lint', 'test'],
        ),
      ]),
    ).toEqual({
      scripts: { release: 'mine', test: 'jest' },
      scriptDefaults: {},
    });
    expect(
      composePackageTemplate([
        base,
        part('b', { scriptDefaults: { release: 'mine' } }, 1, ['release']),
      ]),
    ).toEqual({
      scripts: { lint: 'x' },
      scriptDefaults: { test: 'vitest run', release: 'mine' },
    });
  });

  it.each([
    [
      'a later layer names without listing it',
      [base, part('b', { scripts: { lint: 'y' } }, 1)],
      'b: script "lint" is already named by another template; list it in replacesScripts to replace it',
    ],
    [
      'one layer replaces twice',
      [
        base,
        part('b', { scripts: { lint: 'y' } }, 1, ['lint']),
        part('c', { scripts: { lint: 'z' } }, 1, ['lint']),
      ],
      /^c: script "lint" is already named by another template$/,
    ],
    [
      'is dropped without being listed',
      [part('b', { scripts: { other: null } }, 1)],
      'b: script "other" is null; list it in replacesScripts to drop it',
    ],
  ])('fails on a script %s', (_name, parts, message) => {
    expect(() => composePackageTemplate(parts)).toThrow(message);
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
      composePackageTemplate([{ ...part('t', {}), content: '{' }]),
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

  it.each([
    ['not an object', '[]'],
    ['non-string scripts', '{"scripts":{"a":1}}'],
  ])('fails on a manifest that is %s, naming it', (_name, text) => {
    expect(() =>
      planManagedKeys('packages/a/package.json', text, template),
    ).toThrow(/^packages\/a\/package\.json( scripts)?: /);
  });
});
