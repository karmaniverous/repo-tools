/**
 * The tools are peers and the plugins dependencies: every peer range
 * `repo-tools` states must sit inside what each of its plugins accepts, so
 * an install that satisfies `repo-tools` satisfies them too.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { intersects, subset, validRange } from 'semver';
import { describe, expect, it } from 'vitest';

import { findPackageRoot } from '../sync/packageRoot.ts';

interface Manifest {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const root = findPackageRoot();
const read = (path: string): Manifest =>
  JSON.parse(readFileSync(path, 'utf8')) as Manifest;
const own = read(join(root, 'package.json'));
const peers = own.peerDependencies ?? {};

/** A dependency's own manifest, as npm installed it at the root. */
const manifestOf = (name: string): Manifest =>
  read(join(root, 'node_modules', name, 'package.json'));

/** Each (dependency, peer, its range, ours) where a dependency names one of our peers. */
const pairs = Object.keys(own.dependencies ?? {}).flatMap((dep) =>
  Object.entries(manifestOf(dep).peerDependencies ?? {})
    .filter(([peer]) => peer in peers)
    .map(([peer, theirs]) => [dep, peer, theirs, peers[peer]] as const),
);

/** Each (peer, its peer, its range, ours) where one of our peers names another. */
const peerPairs = Object.keys(peers).flatMap((peer) =>
  Object.entries(manifestOf(peer).peerDependencies ?? {})
    .filter(([other]) => other in peers)
    .map(([other, theirs]) => [peer, other, theirs, peers[other]] as const),
);

describe('peer ranges', () => {
  it('are valid ranges', () => {
    expect(
      Object.entries(peers).filter(([, range]) => validRange(range) === null),
    ).toEqual([]);
  });

  it('cover the plugins that name a peer', () => {
    expect(pairs.map(([, peer]) => peer)).toEqual(
      expect.arrayContaining(['eslint', 'rollup', 'typescript', 'vitest']),
    );
  });

  it.each(pairs)('%s accepts %s %s, which holds ours (%s)', (...pair) => {
    const [, , theirs, ours] = pair;
    expect(subset(ours, theirs, { includePrerelease: true })).toBe(true);
  });

  it('pair the peers that name each other', () => {
    expect(peerPairs.map(([peer, other]) => `${peer} > ${other}`)).toEqual(
      expect.arrayContaining([
        '@vitest/coverage-v8 > vitest',
        'typedoc-plugin-mdn-links > typedoc',
      ]),
    );
  });

  // A peer may pin its tool tighter than we can (coverage-v8 pins one vitest),
  // so a peer pair need only meet: some version satisfies both.
  it.each(peerPairs)('%s accepts %s %s, which meets ours (%s)', (...pair) => {
    const [, , theirs, ours] = pair;
    expect(intersects(ours, theirs, { includePrerelease: true })).toBe(true);
  });
});
