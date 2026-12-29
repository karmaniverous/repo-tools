---
title: Extending repo-tools
---

# Extending repo-tools

An organization whose repos share more than `repo-tools` gives them can put it all in one package of its own, here `@acme/my-tools`. Its repos install both, and one command, `my-tools sync`, writes the files of both. This guide builds that package, moves a repo onto it, and lists what a layer can't do. It needs `repo-tools` 0.3.0 or later.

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
    "@karmaniverous/repo-tools": "^0.3.0",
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

If `templates/` has TypeScript files, such as configs to seed, pass `ignores: ['templates/**']` to `createEslintConfig`: they belong to the repos that get them, not to this package's TypeScript project.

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
    replaces: ['.github/copilot-instructions.md', 'AGENTS.md'],
    replacesScripts: ['release', 'release:pre'],
    seeds: ['deploy.config.json'],
    tokens: { acmeMajor: '2' },
  });
```

- `name` is used in messages.
- `templates` is an absolute path to a folder that exists.
- `replaces` lists the whole files and managed blocks of `repo-tools` that this layer ships its own version of, by their path in the repo, with `<package>/` in front of a file from a [package folder](#templates), such as `<package>/tsdoc.json`. A whole file that both ship and that isn't listed is an error; a managed block that isn't listed holds the lines of both.
- `replacesScripts` lists the scripts of `repo-tools` that this layer's [`package.json` templates](#scripts) replace or drop. A script that both name and that isn't listed is an error.
- `seeds` lists whole files of the layer's own, by their path in the repo, that `sync` writes once and then leaves to the repo: starter files. The config files that `repo-tools` seeds are always seeded, so they don't go here. Nor do they go in `replaces`: the layer's version is the one a repo gets.
- `tokens` are the layer's own: `{{acmeMajor}}` in a template becomes `2`. `ciMajor`, which `repo-tools` defines, is refused, and so is a token in a template that no layer defines. Don't name one `packageRoot`: in a package's folders that is always the way up to the repo root. Nor `ignorePackages`: in the `workspaces` folders that is always the ESLint options that leave the packages out, which a `lint:root` of the layer's own can use too.

### The command

```ts
// src/cli/my-tools/index.ts
import { createProgram } from '@karmaniverous/repo-tools';

import { version } from '../../../package.json';
import { extensionAt } from '../../extension';

const program = createProgram({
  // Three folders up from src/cli/my-tools, and from dist/cli/my-tools.
  extensions: [extensionAt(new URL('../../../', import.meta.url))],
  name: 'my-tools',
  version,
});

program
  .command('hello')
  .description('One of our own commands.')
  .action(() => {
    console.log('hello');
  });

await program.parseAsync();
```

The program is a [Commander](https://github.com/tj/commander.js) one with every `repo-tools` command on it, under the name and version you give. A failed `sync --check` says to run `my-tools sync`. The source has no `#!` line, because `createRollupConfig` adds it, and a file with two doesn't run.

The synced scripts and the release hooks still call `repo-tools` itself (`repo-tools changelog`, `repo-tools check-siblings`), which works because the repo installs both.

### Templates

`templates/` has the same folders as [`repo-tools`' own](https://github.com/karmaniverous/repo-tools#synced-files), and needs only those it uses:

```text
templates/
  base/                                   every repo
    .github/copilot-instructions.md       replaces repo-tools' file
    AGENTS.md                             replaces repo-tools' block
    gitignore                             lines added to the managed block
    npmrc                                 written as .npmrc
    package.json                          more scripts
    eslint.config.ts                      its version of a seeded file
    deploy.config.json                    a starter file of its own, in seeds
  root-library/                           repos that are one published package
    package.json                          its version of the release scripts
  package-library/                        every published workspace package
    LICENSE
    package.json                          the same
  service/                                repos with a packages/service
    packages/service/gitignore            written to packages/service/.gitignore
```

- Store `.gitignore`, `.npmrc` and `.npmignore` without the dot: npm leaves the dotted ones out of the tarball. `sync` puts it back.
- Paths in `package`, `package-library` and `package-api` start at the package, and paths in every other folder at the repo root. There is no per-package folder for a service, so spell the path out, as above. A config file shipped that way, such as `packages/service/vitest.config.ts`, is a whole file, and `sync` overwrites the repo's own unless `seeds` lists it. A whole file that every package gets, such as `tsdoc.json`, can't be spelled out for one: `sync` stops with an error, which `checkExtensions` can't foresee.
- `format` reads only the root's `.prettierignore`, so a line for the packages goes in `base/.prettierignore`, such as `packages/*/generated/`. ESLint checks formatting too: for generated TypeScript, a repo also adds that pattern to the `ignores` in its `eslint.config.ts`.
- How a file is owned follows from its path, as [the README's table](https://github.com/karmaniverous/repo-tools#synced-files) says, whoever ships it. A file that no row names is a whole file: `sync` overwrites it and `sync --check` fails when it differs, unless `seeds` lists it.

What happens where both layers have the same file depends on that ownership:

| Ownership | Both layers ship it |
| --- | --- |
| managed block (`.gitattributes`, `.gitignore`, `.prettierignore`, `AGENTS.md`) | one block with the lines of both, `repo-tools`' first; the extension's alone, if it is in `replaces` |
| `package.json` | the scripts of both; naming one that `repo-tools` names is an error, unless it is in `replacesScripts` |
| merged JSON (`.vscode/*.json`) | merged; where they meet, the extension's value wins |
| whole file | an error, unless it is in `replaces` |
| seeded | the extension's, in repos that get the folder it is in; written once |

A repo that doesn't get the folder your version of a replaced file or block is in keeps `repo-tools`' own, so put a version for every repo in `base`.

To change one line of `.gitignore`, `.prettierignore` or `.gitattributes`, you needn't replace the block. Your lines come after `repo-tools`', and there a later line wins: `!docs/` in your `gitignore` template undoes its `docs/`. Replace `AGENTS.md` if your repos don't change shared content in `repo-tools`, or if your `verify` differs: its block describes both. Carry over the "Tests" section, with its list of harms, from [the original](https://github.com/karmaniverous/repo-tools/blob/main/templates/base/AGENTS.md): it is in no other file.

### Scripts

A template's `package.json` has two keys: `scripts`, which `sync` keeps equal to the template's, and `scriptDefaults`, which it writes once and leaves to the repo.

```json
{
  "scripts": { "typecheck:infra": "tsc -p infra" },
  "scriptDefaults": { "deploy": "my-tools deploy" }
}
```

To change a script that `repo-tools` names, list it in `replacesScripts` and give it a value under either key, whichever one `repo-tools` has it under. To drop it, give it `null` under `scripts`: `sync` then neither writes nor checks it, and a repo that has it keeps it. This one makes releases without `dotenvx`, and has no prereleases:

```json
{ "scripts": { "release": "release-it", "release:pre": null } }
```

Put it in the folders where `repo-tools` names the script. For a published package, that is `root-library` or `package-library`; in `base`, repos that publish nothing would get `release` too. After version 0.4.2, `repo-tools` has the first one's in `root-release`, which a repo that is one private package with a `release` script gets as well. Yours still work in `root-library`, but only `root-release` reaches such a repo. If you change `changelog`, `sync --check` no longer checks that a release's changelog comes from `repo-tools changelog`. Keep it writing `CHANGELOG.md`, because the release runs it.

Within a layer, name a script once for any one repo or package. `service/packages/service/package.json` counts with the package folders, since the service gets the scripts of both. Which of those folders a package gets depends on the repo, so `sync` checks this, before it writes anything, and `checkExtensions` doesn't.

### Tests

`checkExtensions` reads the layers as `sync` would. It throws on an unknown folder or token, a duplicate, and an entry in `replaces`, `replacesScripts` or `seeds` that matches nothing, and returns every path the layers can write, with `<package>/` in front of those from a package folder:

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

Keep the name `createReleaseItConfig`: `sync --check` looks for it in the `.release-it.ts` of every package that is published or has a `release` script. The other factories can have any name:

| Factory | From | Returns | To add to it |
| --- | --- | --- | --- |
| `createEslintConfig` | `/eslint` | an array of config blocks | add blocks after it |
| `createVitestConfig` | `/vitest` | a promise | pass Vitest options, which merge over it; arrays are joined |
| `createRollupConfig` | `/rollup` | an array of builds | pass `entries` and `bin` |
| `createKnipConfig` | `/knip` | a promise | pass `overrides` per package folder; arrays are joined |
| `createReleaseItConfig` | `/release-it` | a promise | pass `branch`, `changelogConfig`, `afterBump`, `siblings` and `overrides` |

### A changelog format of your own

Ship your git-cliff config in `files`, here `cliff.toml` beside `package.json`, and pass its path in the wrapped factory. The file is then found wherever the package is installed:

```ts
import { fileURLToPath } from 'node:url';

const changelogConfig = fileURLToPath(
  import.meta.resolve('@acme/my-tools/cliff.toml'),
);

export const createReleaseItConfig = (options: ReleaseItOptions = {}) =>
  createBase({ branch: 'dev', changelogConfig, ...options });
```

Add `"./cliff.toml": "./cliff.toml"` to `exports`, which that path goes through. A release then uses it for `CHANGELOG.md` and the GitHub notes. See [what it must not skip](https://github.com/karmaniverous/repo-tools#another-changelog-format). For `npm run changelog` on its own, replace the script too: list `changelog` in `replacesScripts`, and give it this value in `root-library/package.json` (under `package-library`, with `{{packageRoot}}/` before `node_modules`):

```json
{
  "scripts": {
    "changelog": "repo-tools changelog --config node_modules/@acme/my-tools/cliff.toml"
  }
}
```

### Other bases

A TypeScript or TypeDoc base of the organization's own is a JSON file that `extends` `repo-tools`' one. Ship it in `files` and `exports`. A TypeDoc base that also extends `@karmaniverous/repo-tools/typedoc/optional-properties.json` [puts off comments on properties](https://github.com/karmaniverous/repo-tools#documented-properties) for every package that extends it.

## Git hooks

The shared branch policy allows `main`, `feature/x`-style branches of a fixed set of types, and `release/1.2.3` or `release/core/1.2.3`. It refuses a commit on `dev`, `preview/x` or `feat/x`. To have another policy, copy [`lefthook/`](https://github.com/karmaniverous/repo-tools/tree/main/lefthook) into your package, change `pre-commit/branch-naming-policy`, and point each repo's `lefthook.yml` at it:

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
3. Run `npx --no my-tools sync` wherever the README says `npx --no repo-tools sync`.
4. Where your layer doesn't ship its own version of a seeded config, import from `@acme/my-tools` what it wraps. For a release branch other than `main`, that is `.release-it.ts` in each package:

   ```ts
   import { createReleaseItConfig } from '@acme/my-tools/release-it';

   export default createReleaseItConfig({ cwd: import.meta.dirname });
   ```

   Then, unless your layer ships them, change `.github/workflows/ci.yml`: add the branch to the `push` branches and, if the installs need `READ_PACKAGES_TOKEN`, [pass it by name](https://github.com/karmaniverous/ci#what-cant-be-set-from-a-workflow) in place of `secrets: inherit`, which works only within `karmaniverous`. If the repo is to call your organization's own workflow, name that under `uses` instead. Change `lefthook.yml` as [above](#git-hooks).

5. Run `npx --no my-tools sync --check`, then `npm run verify`.

A seeded file or a `scriptDefaults` script that a repo already has is never changed. So a repo that already has a config the organization likes, or its own CI caller, keeps it by not deleting it in Adopting's step 3. It must have the seeded file's exact name, such as `eslint.config.ts` or `.github/workflows/ci.yml`: `sync` writes its own beside one with another name. A `.release-it.ts` must still use `createReleaseItConfig`.

### A repo whose checks need more than npm

`verify` is fixed, and it runs `lint`, `typecheck`, `test` and `build` in every package. A repo adds to it, or keeps things out of it, through the scripts that are its own:

- `typecheck`, `test` and `build` are the package's to change. If a service's build needs cloud credentials, keep the part that needs them out of `build`, in a script such as `package`, and run that where the credentials are: in [a CI or deploy workflow of your own](https://github.com/karmaniverous/ci/blob/main/guides/actions.md), since `karmaniverous/ci`'s signs in to nothing.
- `verify:repo`, at the root only, runs last.
- In CI, `package-commands` can list any command, such as `npm run test:integration`.
- knip's project is `src/` and `scripts/`. For a service with code in another folder, such as `app/`, pass `overrides: { 'packages/service': { project: ['app/**/*.ts'], entry: ['app/functions/**/handler.ts'] } }`, and see that `tsconfig.json` and the Vitest coverage options include it.

## What a layer can't do

An extension can't **drop a file** that `repo-tools` writes. It can replace a whole file or a managed block, or ship its own version of a seeded file.
