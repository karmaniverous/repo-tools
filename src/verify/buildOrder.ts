/**
 * Workspace build order: each package after the workspace packages it
 * depends on, otherwise in the order given. Pure.
 *
 * @module
 */

/** What build ordering needs to know about one package. */
export interface OrderablePackage {
  /** Directory relative to the repo root. */
  dir: string;
  /** The package's `name`, when it has one. */
  name?: string;
  /** Every package it names in `dependencies`, `devDependencies`, `peerDependencies` or `optionalDependencies`. */
  dependsOn: readonly string[];
}

/**
 * Order packages so each comes after the workspace packages it depends on;
 * packages with no such constraint keep their given order.
 *
 * @param packages - The workspace packages, in their given order.
 * @returns The same packages in build order.
 * @throws Error naming the packages when their dependencies form a cycle.
 */
export const buildOrder = <T extends OrderablePackage>(
  packages: readonly T[],
): T[] => {
  const byName = new Map(
    packages.flatMap((p) => (p.name === undefined ? [] : [[p.name, p]])),
  );
  const pending = new Map(
    packages.map((p) => [
      p,
      new Set(
        p.dependsOn.flatMap((d) => {
          const dep = byName.get(d);
          return dep === undefined || dep === p ? [] : [dep];
        }),
      ),
    ]),
  );
  const ordered: T[] = [];
  while (pending.size > 0) {
    const ready = [...pending].find(([, deps]) => deps.size === 0)?.[0];
    if (ready === undefined)
      throw new Error(
        `Workspace dependencies form a cycle: ${[...pending.keys()].map((p) => p.dir).join(', ')}`,
      );
    ordered.push(ready);
    pending.delete(ready);
    for (const deps of pending.values()) deps.delete(ready);
  }
  return ordered;
};
