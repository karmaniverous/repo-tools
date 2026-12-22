# repo-tools

Shared tooling for karmaniverous repos: one dev dependency that gives a repo its shared configs, the files it must carry, its release config and one `verify`. CI comes from [`karmaniverous/ci`](https://github.com/karmaniverous/ci), whose caller `repo-tools` writes.

## Adopting

1. Install `repo-tools` and the tools the repo uses (see [Presets](#presets)). Every repo needs the first line, and one that publishes a package needs both. The versions given are the newest that `repo-tools` accepts:

   ```bash
   npm install --save-dev @karmaniverous/repo-tools @types/node@24 @vitest/coverage-v8 eslint knip lefthook prettier typescript@6 vitest
   npm install --save-dev @dotenvx/dotenvx git-cliff release-it rollup@4 typedoc typedoc-plugin-mdn-links
   ```

2. In `package.json`, set `"prettier": "@karmaniverous/repo-tools/prettier"`, `repository`, and `engines.node`. Every package that is published needs the last two as well. Move the repo's own checks from `verify`, if it has one, to `verify:repo`.
3. Delete what the presets and [`ci`](https://github.com/karmaniverous/ci) replace: the old ESLint, Prettier, Vitest, Rollup, knip, TypeDoc, release-it and Lefthook configs (installing Lefthook writes an example `lefthook.yml`; delete that too), the plugins only they used, and the workflows that ran the tests or published the docs. A config `sync` finds in place it leaves as it is, so delete one to get the seeded version, then add back what is the repo's own.
4. Run `npx repo-tools sync` and read the diff: it replaces [whole files](#synced-files), and adds its own lines to the rest. Then run `git add --renormalize .`, since `.gitattributes` now sets every file's line endings.
5. Add the `build` script, which `sync` doesn't write. For the Rollup preset:

   ```json
   "build": "rollup --config rollup.config.ts --configPlugin \"typescript={incremental:false,outputToFilesystem:false}\""
   ```

   A repo with workspaces needs [a little more](#a-repo-with-workspaces). Then run `npm run verify` until it passes. Fix what it finds; an override goes in the repo's own config file.

6. Open a pull request, and follow [`ci`'s adoption steps](https://github.com/karmaniverous/ci#adopting) for its settings, the first secret scan and the required check.

To take a new version later, install it, run `npx repo-tools sync` and commit both together: `sync --check` fails until the synced files match the installed version.

### A repo with workspaces

`sync` writes only at the root. In step 5, also:

- Give each package its own `typecheck`, `test` and, if it is published, `build` script, with a copy of the root's `tsconfig.json`, a `rollup.config.ts` that exports `createRollupConfig({ entries: { index: 'src/index.ts' } })`, and a `vitest.config.ts` that exports `createVitestConfig({ root: import.meta.dirname })`. Leave out `lint`: the root's covers every package, and the TSDoc rule finds `tsdoc.json` only when ESLint runs from the root.
- Add a `build` script at the root that builds the packages, each after those it depends on: `ci` runs it before the pack check. If they use the Rollup script above, install `@rollup/plugin-typescript` at the root too, or knip reports it.
- If a package imports another, map that package's name to its source in `compilerOptions.paths`, both in the importing package's `tsconfig.json` and in the root's. `lint` and `docs` run before anything is built.
- List each package's entry file in `typedoc.json`'s `entryPoints`: docs are only built from the root.
- Give each package you release a `.release-it.ts` that exports `createReleaseItConfig({ cwd: import.meta.dirname })`, and the [release scripts](#releasing), reading the root's one `.env.local`:

  ```json
  "changelog": "repo-tools changelog",
  "release": "dotenvx run -f ../../.env.local -- release-it",
  "release:pre": "dotenvx run -f ../../.env.local -- release-it --github.preRelease --preRelease --no-git.requireBranch"
  ```

## Detection

Nothing is declared. `repo-tools` reads the facts a repo already states:

- **Shape.** A root `package.json` with `workspaces` is the `workspaces` shape; otherwise `root`, where the root is the one package. Workspace patterns resolve as npm resolves them, except for a few edge cases the source documents.
- **Kinds**, which add up:
  - `library`: publishable (not `private`);
  - `service`: the package at `packages/service`;
  - `app`: private and built with Vite (a `vite.config.*` file or a `vite` dependency).
- **`bin`**: a package that declares one gets the CLI checks, without a kind of its own.

A published service is both `library` and `service`; a private package with no Vite has no kinds.

A **template package**, one with an undotted `gitignore`, `npmrc` or `nvmrc` beside its `package.json` (npm won't publish the dotted names), gets no synced files and lends no kinds.

```ts
import { detectRepo, formatDetection } from '@karmaniverous/repo-tools';

console.log(formatDetection(await detectRepo()));
// shape: workspaces
//   packages/core (@scope/core): library
//   packages/service (@scope/service): library, service, bin
```

## Presets

The tools are peers: a repo installs `eslint`, `typescript`, `vitest`, `@vitest/coverage-v8`, `prettier`, `knip`, `rollup`, `typedoc`, `typedoc-plugin-mdn-links`, `release-it`, `git-cliff`, `@dotenvx/dotenvx` and `lefthook` itself, as devDependencies, at versions inside `repo-tools`' peer ranges (only `prettier` is required). `@vitest/coverage-v8` must be the same version as `vitest`. The TypeScript base names Node's types, so a repo also installs `@types/node`; an `app` also needs `vite` and `jsdom`. The plugins those tools load are `repo-tools`' own dependencies, and a test keeps every peer range inside what each plugin accepts. `@vitest/coverage-v8` and `typedoc-plugin-mdn-links` are peers rather than dependencies: each must match its tool's version.

| Tool                   | `repo-tools` ships                                                                                                                                                                                                                                                                                         | The repo's file                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| TypeScript             | `tsconfig/base.json`, plus `library.json`, `service.json` and `app.json` (JSX and the DOM) to compose after it                                                                                                                                                                                             | `tsconfig.json`: `extends`, `include`                                |
| TypeDoc                | `typedoc/base.json`, with no paths                                                                                                                                                                                                                                                                         | `typedoc.json` at the root: `extends`, `entryPoints`, `out`          |
| Prettier               | `@karmaniverous/repo-tools/prettier`                                                                                                                                                                                                                                                                       | `"prettier": "@karmaniverous/repo-tools/prettier"` in `package.json` |
| ESLint                 | `createEslintConfig()`: strict and stylistic type-checked TypeScript, TSDoc syntax, sorted imports, Prettier, Vitest rules for tests; options `maxLines` (code lines, not counting blanks and comments), `ignores`, `rules`, `tsconfigRootDir`                                                             | `eslint.config.ts`                                                   |
| Vitest                 | `createVitestConfig({ root })`: V8 coverage over `src/`, reported and not gated; jsdom for an `app`; any Vitest config merges over it                                                                                                                                                                      | `vitest.config.ts`                                                   |
| Rollup                 | `createRollupConfig({ entries, bin })`: ESM and `.d.ts` per entry, a CLI with a shebang per `bin`, dependencies and peers external                                                                                                                                                                         | `rollup.config.ts`                                                   |
| knip                   | `createKnipConfig({ root, overrides })`: a workspace per package, entries and project files found by layout; `overrides` merge per workspace directory                                                                                                                                                     | `knip.config.ts`                                                     |
| release-it + git-cliff | `createReleaseItConfig({ cwd, branch })`: tag `x.y.z` (or `<folder>/x.y.z` in a workspace package), release only from `branch` (`main` by default), git-cliff changelog and release notes, `npm run verify` first, npm publish for a `library`, then a `release/<tag>` branch; see [Releasing](#releasing) | `.release-it.ts`                                                     |
| Lefthook               | `lefthook/base.yml` and its hook scripts: the GitHub-flow branch-name policy and the `[ISSUE]` commit prefix                                                                                                                                                                                               | `lefthook.yml`: `source_dir`, `extends`                              |

Every factory that cares about kinds (ESLint, Vitest, release-it) takes an optional `kinds`. Without it, the factory runs Detection as it loads, for the package in the directory it is given (`tsconfigRootDir`, `root` or `cwd`, the current directory by default); a workspaces root gets every package's kinds. Pass the config file's own folder, as the seeded configs do, so detection follows the file wherever the tool runs from:

```ts
// eslint.config.ts
import { createEslintConfig } from '@karmaniverous/repo-tools/eslint';

export default createEslintConfig({ tsconfigRootDir: import.meta.dirname });
```

The ESLint, Vitest, knip and release-it factories return promises, which each tool accepts as a config file's default export. `sync` seeds each of these config files once, passing its own folder and no `kinds`, and after that it is the repo's: every repo gets `eslint.config.ts`, `knip.config.ts`, `lefthook.yml` and `tsconfig.json`; a `root`-shape repo gets `vitest.config.ts`; a repo with a `library` gets `typedoc.json`, and one that is a single `library` package gets `rollup.config.ts` and `.release-it.ts`. `sync` also writes `tsdoc.json`, which defines TypeDoc's tags (`@module`, `@category`, …) so the TSDoc lint rule accepts them, whether or not the repo has TypeDoc. The seeded `tsconfig.json` extends `base.json` only: add the kind bases your packages need.

## Releasing

A release runs from your desktop. Once per clone, copy `.env.local.template` to `.env.local`, which git ignores, and put a GitHub personal access token in it. Then, on an up-to-date `main`, in the folder of the package to release:

```bash
npm run release              # or: npm run release -- minor
npm run release:pre          # a prerelease, from any branch
npm run release:pre -- 1.3.0-0
npm run changelog            # rewrite CHANGELOG.md without releasing
```

`release` loads the token with `dotenvx` and runs `release-it`, which:

1. runs the repo's `verify`;
2. bumps the version, builds a published package again so that the build carries the new version, and writes `CHANGELOG.md`;
3. commits (`chore: release v1.2.3`, or `chore: release @scope/core v1.2.3` in a workspace package), tags and pushes;
4. publishes a `library` to npm, and makes a GitHub release named after the package, such as `core@1.2.3`;
5. pushes a branch at the release, `release/1.2.3` or `release/core/1.2.3`, and returns to the one you were on.

`sync` writes these scripts in a repo that is one published package. A package in a repo with workspaces [has its own](#a-repo-with-workspaces), and so does a private one that makes releases.

## Synced files

Some files a tool, git or GitHub reads only from the repo. `repo-tools sync` writes them; `repo-tools sync --check` writes nothing and exits non-zero when one differs from what the installed `repo-tools` would write, printing a diff. Every run prints the detection and a result per file.

The templates are real files under [`templates/`](https://github.com/karmaniverous/repo-tools/tree/main/templates), one folder per audience, each at the path it has in a repo:

| Folder                      | Who gets it                            |
| --------------------------- | -------------------------------------- |
| `base`                      | every repo                             |
| `root`, `workspaces`        | repos of that shape                    |
| `library`, `service`, `app` | repos where some package has that kind |
| `root-library`              | repos that are one published package   |

The tree is the manifest: a file added there is synced with no code change. Paths are relative to the repo root. npm never packs a file named `.gitignore`, `.npmrc` or `.npmignore`, so those templates are stored undotted (`templates/base/gitignore`) and written dotted.

How a file is owned depends on its path:

| Ownership     | Files                                                                                                                                                                | What stays the repo's                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| managed block | `.gitignore`, `.prettierignore`, `AGENTS.md`                                                                                                                         | lines outside the `repo-tools: managed block` markers                                                                 |
| managed keys  | `package.json`                                                                                                                                                       | every key, scripts the template doesn't name, and the value of a canonical script that runs the package's own command |
| merged JSON   | `.vscode/*.json`                                                                                                                                                     | extra keys and array items; the template wins where they meet, and key order is never a difference                    |
| seeded        | each preset's config file (`eslint.config.ts`, `tsconfig.json`, …)                                                                                                   | everything, once written                                                                                              |
| whole file    | everything else (`.gitattributes`, `.editorconfig`, `.nvmrc`, `CLAUDE.md`, `tsdoc.json`, `.env.local.template`, `.github/workflows/ci.yml`, copilot instructions, …) | nothing                                                                                                               |

A managed block, `package.json` scripts and merged JSON compose from every folder the repo gets, in the table's order. `.github/workflows/ci.yml` calls [`karmaniverous/ci`](https://github.com/karmaniverous/ci), the same in every repo; what differs between repos is in `package.json`'s [`ci` key](https://github.com/karmaniverous/ci#the-ci-key). A repo whose own workflow it calls, by its `repository` field, keeps that workflow. Two folders shipping the same whole or seeded file is an error. A template may hold only documented tokens: `{{ciMajor}}` is the `karmaniverous/ci` major the caller pins (`1`). `${{ … }}` GitHub expressions are not tokens and are copied as they are; any other `{{…}}` is an error. JSON files are written as the repo's Prettier config formats them; merged JSON is edited in place, value by value, and a key it adds goes first in its object, so the repo's comments survive, beside the keys they annotate, everywhere except inside an array (or a value of another type) that `repo-tools` changes. One exception: a comment at the end of an object's opening-brace line moves onto the last key added to that object.

A file with no managed block gets one at the top, or at the end in Markdown, below the repo's own title. Broken markers (one without the other, two blocks, the end before the start) stop `sync` with an error naming the file, rather than leave stale lines behind. A `scriptDefaults` script or a seeded file that is missing is written again: to opt out, give it a value of your own rather than deleting it. A canonical script that runs the package's own command with arguments (the script's first word is one of its `bin` names, as `repo-tools verify` is for `repo-tools`) keeps the repo's value when that runs something and ends with the same arguments, because npm can't run a package's own `bin` by name: `repo-tools` itself runs `tsx src/cli/repo-tools/index.ts verify`. `sync --check` checks only that ending, since the package that provides a command is trusted to run it from source. In practice only `repo-tools` itself meets this; see [verify](#verify).

### Extensions

A package that builds on `repo-tools` layers its own templates after `repo-tools`' and runs the same command:

```ts
#!/usr/bin/env node
import { fileURLToPath } from 'node:url';

import { createProgram, defineExtension } from '@karmaniverous/repo-tools';

const extension = defineExtension({
  name: '@scope/my-tools',
  // this bin is bundled at dist/cli/my-tools/index.js; templates/ sits at the package root
  templates: fileURLToPath(new URL('../../../templates', import.meta.url)),
  // whole files of repo-tools this layer replaces; any other duplicate fails
  replaces: ['.github/copilot-instructions.md'],
  tokens: { myMajor: '2' },
});

await createProgram({ extensions: [extension] }).parseAsync();
```

An extension's `templates` folder has the same layout as `repo-tools`' own, and must exist. It may not redefine a token an earlier layer defines. `syncRepo({ root, check, extensions })` does the same from code, and `checkExtensions(extensions)` checks an extension's layering (folders, tokens, duplicates, `replaces`) for its own tests, returning every destination the layers write.

## verify

`repo-tools verify` (`npm run verify`, a canonical script at the root, which `sync --check` fails if it is anything else; the package that provides the command is the [one exception](#synced-files)) is the one definition of green: run it before every push; release-it runs it before a release, and [`karmaniverous/ci`](https://github.com/karmaniverous/ci) runs it on Linux and Windows. It runs, in order, stopping at the first gate that fails:

1. `repo-tools sync --check`;
2. at the root: `format:check`, `lint`, `typecheck`, `knip`, `docs`;
3. in each package, in workspace build order (each package after the workspace packages it depends on): `lint`, `typecheck`, `test`, `build`;
4. the pack check, for each publishable package;
5. `verify:repo`, the repo's own extra gates, at the root: add checks of your own there. A repo that had its own `verify` moves those checks to `verify:repo`, since `sync` now overwrites `verify`.

A script a package doesn't have is skipped, and every run lists what it skipped; a repo with no gate script at all fails, so green always means something was checked. In the `root` shape the root is the one package, so each script runs once. Docs are built only at the root: `verify` fails when any other package has a `docs` script. Template packages are left alone. `repo-tools verify --ci` skips the pack check and the root `docs`, which CI runs once in jobs of their own.

### Pack check

`repo-tools pack-check`, run after the build, packs each publishable package (a `library` that is not a template package) with no lifecycle scripts and fails when:

- `dist` is empty while `files` ships it or an entry names a file in it, or a file that `main`, `module`, `types`, `bin` or `exports` names is not in the tarball;
- the tarball holds a forbidden file: any `*.local` file, or one matching a glob in the root `package.json`'s `ci.pack.forbidden`;
- the tarball won't install in a scratch consumer (with the tarballs of the workspace packages it depends on, and its required peers and `@types/node` at the versions the repo has installed);
- the main entry won't load, or a `bin` fails `--help`, without the package's optional peers (`peerDependenciesMeta`);
- the optional peers won't install (no other entry point is then loaded and no types are checked);
- with the optional peers installed too, any other entry point won't load;
- a strict consumer `tsc` (`nodenext`, `skipLibCheck: false`) rejects the types of any typed entry point.

An entry point is loaded once for each file a consumer can reach: the one its `import` conditions reach, through `import()`, and a different one its `require` conditions reach, through `require()`. So both builds of a dual entry are proved, and a failure names the entry, the loader and the file.

```json
"ci": {
  "pack": { "forbidden": ["**/*.test.*"] }
}
```

`verifyRepo({ root, ci, extensions })` and `packCheckRepo(root)` do the same from code.

## Development

Requires the Node version in `.nvmrc`.

```bash
npm ci
npm run verify
```

This repo runs its own `verify` from source. Its `verify:repo` packs the package again and proves what only `repo-tools` promises: every template is in the tarball, the installed bin reports this version and syncs a fresh repo to a clean `sync --check`, and the runtime entry detects a repo. Then it syncs a small library repo from the tarball, installs the peer tools at the versions this repo uses, and runs `tsc`, ESLint, Prettier, Vitest, TypeDoc, knip, `lefthook validate`, a Rollup build and release-it's config loader on it, through the seeded configs. CI is [`karmaniverous/ci`](https://github.com/karmaniverous/ci), through the same caller every repo gets.

## License

BSD-3-Clause

---

Built for you with ❤️ on Bali! Find more great tools & templates on [my GitHub Profile](https://github.com/karmaniverous).

Need a team that builds like this? [John Galt Services](https://johngalt.id) gets it done fast, right, and for less than you'd expect.
