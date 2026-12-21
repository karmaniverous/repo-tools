# repo-tools

Shared tooling for karmaniverous repos: one dev dependency that gives a repo its shared configs, the files it must carry, its release config and one `verify`. CI comes from [`karmaniverous/ci`](https://github.com/karmaniverous/ci), whose caller `repo-tools` writes.

> **Status: under construction.** This release detects a repo's shape and its packages' kinds. Synced files, presets, `verify` and the adoption guide follow before 0.1.0.

## Detection

Nothing is declared. `repo-tools` reads the facts a repo already states:

- **Shape.** A root `package.json` with `workspaces` is the `workspaces` shape; otherwise `root`, where the root is the one package. Workspace patterns resolve as npm resolves them, bar a few degenerate patterns the source documents.
- **Kinds**, which add up:
  - `library`: publishable (not `private`);
  - `service`: the package at `packages/service`;
  - `app`: private and built with Vite (a `vite.config.*` file or a `vite` dependency).
- **`bin`**: a package that declares one gets the CLI checks, without a kind of its own.

A published service is both `library` and `service`; a private package with no Vite has no kinds.

```ts
import { detectRepo, formatDetection } from '@karmaniverous/repo-tools';

console.log(formatDetection(await detectRepo()));
// shape: workspaces
//   packages/core (@scope/core): library
//   packages/service (@scope/service): library, service, bin
```

## Development

Requires the Node version in `.nvmrc`.

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run knip
npm run build && npm run docs && npm run pack:check
```

`pack:check` packs the package, installs the tarball into a scratch consumer, and checks its files, its `repo-tools` bin, its runtime entry and a strict consumer typecheck. CI runs every gate on Linux and Windows, on the `engines.node` floor and the `.nvmrc` version.

## License

BSD-3-Clause
