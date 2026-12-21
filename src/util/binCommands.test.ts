import { describe, expect, it } from 'vitest';

import { binCommands } from './binCommands.ts';

describe('binCommands', () => {
  it.each([
    [
      'a string, named after the unscoped package',
      '@scope/tool',
      'cli.js',
      { tool: 'cli.js' },
    ],
    ['a string, unscoped', 'tool', 'cli.js', { tool: 'cli.js' }],
    ['a string with no name', undefined, 'cli.js', {}],
    ['a map, keeping string files', 'x', { a: 'a.js', b: 1 }, { a: 'a.js' }],
    ['nothing', 'x', undefined, {}],
  ])('reads %s', (_case, name, bin, expected) => {
    expect(binCommands(name, bin)).toEqual(expected);
  });
});
