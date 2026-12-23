---
title: Extending repo-tools
---

# Extending repo-tools

An organization whose repos share more than `repo-tools` gives them can put it all in one package of its own, here `@acme/my-tools`. Its repos install both, and one command, `my-tools sync`, writes the files of both. This guide builds that package, moves a repo onto it, and lists what a layer can't do as of `repo-tools` 0.1.0.

## What goes in the package

| The organization's own | How |
| --- | --- |
| Files its repos carry | [`templates/`](#templates) |
| Defaults for a preset | [a factory that wraps `repo-tools`' one](#presets) |
| Commands | [on the same program](#the-command) |
| Git hooks | [a `lefthook/` folder](#git-hooks) |
| CI | not here: a workflow that uses [`karmaniverous/ci`'s actions](https://github.com/karmaniverous/ci/blob/main/guides/actions.md) |

```text
my-tools/
  lefthook/                 the organization's hooks, if it has any
  src/cli/my-tools/index.ts the command
  src/extension.ts          the layer
  src/index.ts
  src/presets/releaseIt.ts  a wrapped preset
  templates/                files its repos carry
```

## The package

It is a repo, or a workspace package, that adopts `repo-tools` as [the README](https://github.com/karmaniverous/repo-tools#adopting) says, with these differences in `package.json`:

```json
{
  "name": "@acme/my-tools",
  "type": "module",
  "bin": { "my-tools": "./dist/cli/my-tools/index.js" },
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" },
    "./release-it": {
      "types": "./dist/release-it.d.ts",
      "default": "./dist/release-it.js"
    },
    "./package.json": "./package.json"
  },
  "files": ["dist", "lefthook", "templates"],
  "scripts": {
    "sync": "tsx src/cli/my-tools/index.ts sync"
  },
  "peerDependencies": {
    "@karmaniverous/repo-tools": "^0.1.0",
    "release-it": "^21.3.0"
  },
  "peerDependenciesMeta": { "release-it": { "optional": true } }
}
```

- **`repo-tools` is a peer**, and a devDependency too. The synced files name `@karmaniverous/repo-tools` and `node_modules/@karmaniverous/repo-tools`, so a repo must have one copy, at the top of its `node_modules`. Never bundle it: it finds its templates beside its own code.
- **A tool whose types a wrapped preset shows**, here `release-it`, is an optional peer. Without it the pack check fails, since a consumer's `tsc` can't find the types.
- **To publish it to GitHub Packages**, see [Before the first release](https://github.com/karmaniverous/repo-tools#before-the-first-release).
- **`sync` runs from source**, with `tsx` as a devDependency, so that the package gets its own layer before it is built. In a repo with workspaces, the root's script is `tsx packages/my-tools/src/cli/my-tools/index.ts sync`.

`rollup.config.ts` lists the entries and the command:

```ts
import { createRollupConfig } from '@karmaniverous/repo-tools/rollup';

export default createRollupConfig({
  entries: {
    index: 'src/index.ts',
    'release-it': 'src/presets/releaseIt.ts',
  },
  bin: { 'my-tools': 'src/cli/my-tools/index.ts' },
});
```

knip knows `src/index.ts` and `src/cli/*/index.ts` as entries, so name the presets:

```ts
import { createKnipConfig } from '@karmaniverous/repo-tools/knip';

export default createKnipConfig({
  root: import.meta.dirname,
  overrides: { '.': { entry: ['src/presets/*.ts'] } },
});
```

In a repo with workspaces, the key is the package's folder, such as `packages/my-tools`.

## The layer

```ts
// src/extension.ts
import { fileURLToPath } from 'node:url';

import { defineExtension } from '@karmaniverous/repo-tools';

/**
 * Acme's layer.
 *
 * @param root - URL of this package's root, with a slash at the end.
 * @returns The extension.
 */
export const extensionAt = (root: URL) =>
  defineExtension({
    name: '@acme/my-tools',
    templates: fileURLToPath(new URL('templates', root)),
    replaces: ['.github/copilot-instructions.md'],
    tokens: { acmeMajor: '2' },
  });
```

- `name` is used in messages.
- `templates` is an absolute path to a folder that exists.
- `replaces` lists the whole files of `repo-tools` that this layer ships its own version of, by their path in the repo, with `<package>/` in front of a file from a [package folder](#templates), such as `<package>/tsdoc.json`. A whole file that both ship and that isn't listed is an error.
- `tokens` are the layer's own: `{{acmeMajor}}` in a template becomes `2`. `ciMajor`, which `repo-tools` defines, is refused, and so is a token in a template that no layer defines. Don't name one `packageRoot`: in a package's folders that is always the way up to the repo root.

### The command

```ts
// src/cli/my-tools/index.ts
import { createProgram } from '@karmaniverous/repo-tools';

import { extensionAt } from '../../extension';

const program = createProgram({
  // Three folders up from src/cli/my-tools, and from dist/cli/my-tools.
  extensions: [extensionAt(new URL('../../../', import.meta.url))],
}).name('my-tools');

program
  .command('hello')
  .description('One of our own commands.')
  .action(() => {
    console.log('hello');
  });

await program.parseAsync();
```

The program is a [Commander](https://github.com/tj/commander.js) one with every `repo-tools` command on it. The source has no `#!` line, because `createRollupConfig` adds it, and a file with two doesn't run.

The synced scripts and the release hooks still call `repo-tools` itself (`repo-tools changelog`, `npx repo-tools check-siblings`), which works because the repo installs both.

### Templates

`templates/` has the same folders as [`repo-tools`' own](https://github.com/karmaniverous/repo-tools#synced-files), and needs only those it uses:

```text
templates/
  base/                                   every repo
    .github/copilot-instructions.md       replaces repo-tools' file
    gitignore                             lines added to the managed block
    npmrc                                 written as .npmrc
    package.json                          more scripts
  package-library/                        every published workspace package
    LICENSE
  service/                                repos with a packages/service
    packages/service/gitignore            written to packages/service/.gitignore
```

- Store `.gitignore`, `.npmrc` and `.npmignore` without the dot: npm leaves the dotted ones out of the tarball. `sync` puts it back.
- Paths in `package` and `package-library` start at the package, and paths in every other folder at the repo root. There is no per-package folder for a service, so spell the path out, as above. Don't ship a config file that way, such as `packages/service/vitest.config.ts`: there it isn't seeded but a whole file, and `sync` overwrites the repo's own.
- `format` reads only the root's `.prettierignore`, so a line for the packages goes in `base/.prettierignore`, such as `packages/*/generated/`. ESLint checks formatting too: for generated TypeScript, a repo also adds that pattern to the `ignores` in its `eslint.config.ts`.
- How a file is owned follows from its path, as [the README's table](https://github.com/karmaniverous/repo-tools#synced-files) says, whoever ships it. A file that no row names is a whole file: `sync` overwrites it and `sync --check` fails when it differs.

What happens where both layers have the same file depends on that ownership:

| Ownership | Both layers ship it |
| --- | --- |
| managed block (`.gitignore`, `.prettierignore`, `AGENTS.md`) | one block with the lines of both, `repo-tools`' first |
| `package.json` | the scripts of both; naming one that `repo-tools` names is an error |
| merged JSON (`.vscode/*.json`) | merged; where they meet, the extension's value wins |
| whole file | an error, unless it is in `replaces` |
| seeded | an error, whether or not it is in `replaces` |

A template's `package.json` has two keys: `scripts`, which `sync` keeps equal to the template's, and `scriptDefaults`, which it writes once and leaves to the repo.

```json
{
  "scripts": { "typecheck:infra": "tsc -p infra" },
  "scriptDefaults": { "deploy": "my-tools deploy" }
}
```

Name a script in one place only. `service/packages/service/package.json` isn't checked against the package folders, `repo-tools`' own included: a script there that every package gets isn't reported. If it is one that `repo-tools` fixes, such as `lint`, and has another value, `sync --check` never passes.

### Tests

`checkExtensions` reads the layers as `sync` would. It throws on an unknown folder or token, a duplicate, and a `replaces` entry that matches nothing, and returns every path the layers can write, with `<package>/` in front of those from a package folder:

```ts
import { checkExtensions } from '@karmaniverous/repo-tools';
import { expect, it } from 'vitest';

import { extensionAt } from './extension';

it('layers over repo-tools', async () => {
  const written = await checkExtensions([
    extensionAt(new URL('../', import.meta.url)),
  ]);

  expect(written).toContain('.npmrc');
});
```

`syncRepo({ root, check, extensions })` runs a whole sync, for a test that syncs a sample repo in a temporary folder twice and expects the second run to change nothing.

## Presets

A wrapped factory gives the organization's defaults, and takes the same options:

```ts
// src/presets/releaseIt.ts
import {
  createReleaseItConfig as createBase,
  type ReleaseItOptions,
} from '@karmaniverous/repo-tools/release-it';

/**
 * A package's release-it config, releasing from `dev`.
 *
 * @param options - Any of repo-tools' options.
 * @returns The release-it config.
 */
export const createReleaseItConfig = (options: ReleaseItOptions = {}) =>
  createBase({ branch: 'dev', ...options });
```

Keep the name `createReleaseItConfig`: `sync --check` looks for it in the `.release-it.ts` of every published package. The other factories can have any name:

| Factory | From | Returns | To add to it |
| --- | --- | --- | --- |
| `createEslintConfig` | `/eslint` | an array of config blocks | add blocks after it |
| `createVitestConfig` | `/vitest` | a promise | pass Vitest options, which merge over it; arrays are joined |
| `createRollupConfig` | `/rollup` | an array of builds | pass `entries` and `bin` |
| `createKnipConfig` | `/knip` | a promise | pass `overrides` per package folder; arrays are joined |
| `createReleaseItConfig` | `/release-it` | a promise | pass `branch`, `afterBump` and `overrides` |

A TypeScript or TypeDoc base of the organization's own is a JSON file that `extends` `repo-tools`' one. Ship it in `files` and `exports`.

## Git hooks

The shared branch policy allows `main`, `feature/x`-style branches of a fixed set of types, and `release/1.2.3`. It refuses a commit on `dev`, `preview/x` or `feat/x`. To have another policy, copy [`lefthook/`](https://github.com/karmaniverous/repo-tools/tree/main/lefthook) into your package, change `pre-commit/branch-naming-policy`, and point each repo's `lefthook.yml` at it:

```yaml
source_dir: node_modules/@acme/my-tools/lefthook
extends:
  - node_modules/@acme/my-tools/lefthook/base.yml
```

Copy `base.yml` and both hook scripts: Lefthook reads scripts from one `source_dir`, so a repo gets all its shared hook scripts from the same package.

## Move a repo onto it

Follow [Adopting](https://github.com/karmaniverous/repo-tools#adopting), with these changes:

1. Install `@acme/my-tools` along with everything step 1 lists, `@karmaniverous/repo-tools` included. If it is on GitHub Packages, write the registry lines into the repo's `.npmrc` first, even if `my-tools` ships that file, and have the token they name in your shell: npm doesn't read `.env.local`.
2. **Before the first sync**, set the root's `sync` script: `npm pkg set scripts.sync="my-tools sync"`. `verify` runs `npm run sync -- --check`, and `sync` keeps the value the repo gives it. Left out, `sync` writes `repo-tools sync`, which would take the organization's lines and files as differences.
3. Run `npx my-tools sync` wherever the README says `npx repo-tools sync`.
4. In the seeded configs, import from `@acme/my-tools` what it wraps. For a release branch other than `main`, that is `.release-it.ts` in each package:

   ```ts
   import { createReleaseItConfig } from '@acme/my-tools/release-it';

   export default createReleaseItConfig({ cwd: import.meta.dirname });
   ```

   Then change `.github/workflows/ci.yml`: add the branch to the `push` branches and, if the installs need `READ_PACKAGES_TOKEN`, [pass it by name](https://github.com/karmaniverous/ci#what-cant-be-set-from-a-workflow) in place of `secrets: inherit`, which works only within `karmaniverous`. If the repo is to call your organization's own workflow, name that under `uses` instead. Change `lefthook.yml` as [above](#git-hooks).

5. Run `npx my-tools sync --check`, then `npm run verify`.

A seeded file or a `scriptDefaults` script that a repo already has is never changed. So a repo that already has a config the organization likes, or its own CI caller, keeps it by not deleting it in Adopting's step 3. It must have the seeded file's exact name, such as `eslint.config.ts` or `.github/workflows/ci.yml`: `sync` writes its own beside one with another name. A `.release-it.ts` must still use `createReleaseItConfig`.

### A repo whose checks need more than npm

`verify` is fixed, and it runs `lint`, `typecheck`, `test` and `build` in every package. A repo adds to it, or keeps things out of it, through the scripts that are its own:

- `typecheck`, `test` and `build` are the package's to change. If a service's build needs cloud credentials, keep the part that needs them out of `build`, in a script such as `package`, and run that where the credentials are: in [a CI or deploy workflow of your own](https://github.com/karmaniverous/ci/blob/main/guides/actions.md), since `karmaniverous/ci`'s signs in to nothing.
- `verify:repo`, at the root only, runs last.
- In CI, `package-commands` can list any command, such as `npm run test:integration`.
- knip's project is `src/`. For a service with code in another folder, such as `app/`, pass `overrides: { 'packages/service': { project: ['app/**/*.ts'], entry: ['app/functions/**/handler.ts'] } }`, and see that `tsconfig.json` and the Vitest coverage options include it.

## What a layer can't do

As of 0.1.0, an extension can't:

- **ship a [seeded file](https://github.com/karmaniverous/repo-tools#synced-files) that `repo-tools` ships**, such as `eslint.config.ts`, `.release-it.ts`, `lefthook.yml` or `.github/workflows/ci.yml`. A new repo gets `repo-tools`' version, to change by hand once; an existing file is kept.
- **ship a starter file of its own**: only the config files the README lists as seeded are written once, and any other file is kept equal to its template. Have repos copy a starter from the package's docs instead.
- **change or drop a script that `repo-tools` names**, `scripts` and `scriptDefaults` alike. A repo can still change a `scriptDefaults` one. `release` and `release:pre` are fixed, so they always load `.env.local` with `dotenvx`.
- **drop a file, or a line of a managed block**, that `repo-tools` writes. It can replace a whole file.
- **give the program its own version**: `my-tools --version` prints `repo-tools`' version. A failed `sync --check` also says to run `repo-tools sync`, where your repos run `npm run sync`.
