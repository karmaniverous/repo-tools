import { describe, expect, it } from 'vitest';

import { buildOrder, type OrderablePackage } from './buildOrder.ts';

const pkg = (
  dir: string,
  dependsOn: string[] = [],
  name: string | null = dir,
): OrderablePackage => ({ dir, dependsOn, ...(name === null ? {} : { name }) });

const dirs = (packages: OrderablePackage[]) =>
  buildOrder(packages).map((p) => p.dir);

describe('buildOrder', () => {
  it('keeps the given order when nothing depends on a sibling', () => {
    expect(dirs([pkg('b', ['lodash']), pkg('a'), pkg('c')])).toEqual([
      'b',
      'a',
      'c',
    ]);
  });

  it('puts each package after the siblings it depends on, transitively', () => {
    expect(
      dirs([pkg('app', ['mid']), pkg('mid', ['core']), pkg('core')]),
    ).toEqual(['core', 'mid', 'app']);
  });

  it('ignores a package naming itself and packages with no name', () => {
    expect(
      dirs([pkg('c', ['b']), pkg('a', ['a']), pkg('b', ['a'], null)]),
    ).toEqual(['c', 'a', 'b']);
  });

  it('fails on a cycle, naming the packages in it', () => {
    expect(() => dirs([pkg('x'), pkg('a', ['b']), pkg('b', ['a'])])).toThrow(
      'Workspace dependencies form a cycle: a, b',
    );
  });
});
