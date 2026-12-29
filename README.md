# repo-tools

Shared tooling for karmaniverous repos: one dev dependency that gives a repo its shared configs, the files it must carry, one set of `package.json` scripts and one release process. CI comes from [`karmaniverous/ci`](https://github.com/karmaniverous/ci), whose first caller `repo-tools` writes.

An organization with rules of its own can put a package of its own on top: see [Extending repo-tools](https://github.com/karmaniverous/repo-tools/blob/main/guides/extending.md).

## Adopting

1. Install `repo-tools` and the tools the repo uses (see [Presets](#presets)). Every repo needs the first line, and one that publishes a package needs both. A repo that [makes releases but publishes nothing](#a-package-that-isnt-on-npm) needs `@dotenvx/dotenvx`, `git-cliff` and `release-it` from the second. The versions given are the newest that `repo-tools` accepts:

   ```bash
   npm install --save-dev @karmaniverous/repo-tools @types/node@24 @vitest/coverage-v8 eslint knip lefthook prettier typescript@6 vitest
   npm install --save-dev @dotenvx/dotenvx git-cliff release-it rimraf rollup@4 typedoc typedoc-plugin-mdn-links typedoc-plugin-replace-text
   ```

2. In `package.json`, set `"prettier": "@karmaniverous/repo-tools/prettier"`, `repository`, and `engines.node`. Every package that is published needs the last two as well. Move the repo's own checks from `verify`, if it has one, to `verify:repo`, and what the root of a repo with workspaces tests itself from `test` to `test:root`.
3. Delete what the presets and [`ci`](https://github.com/karmaniverous/ci) replace: the old ESLint, Prettier, Vitest, Rollup, knip, TypeDoc, release-it, git-cliff and Lefthook configs (a `release-it` key in `package.json` counts, and installing Lefthook writes an example `lefthook.yml`; delete those too), the plugins only they used, the `changelog` script, and the workflows that ran the tests or published the docs. A config `sync` finds in place it leaves as it is, so delete one to get the seeded version, then add back what is the repo's own.
4. Run `npx --no repo-tools sync` (without `--no`, npx offers to download an unrelated `repo-tools` when this one isn't installed) and read the diff: it replaces [whole files](#synced-files), and adds its own lines to the rest. It prints every `package.json` script it replaces, so check that nothing the old one ran is lost. Then run `git add --renormalize .`, since `.gitattributes` now sets every file's line endings.
5. Run `npm run verify` until it passes. Fix what it finds; an override goes in the repo's own config file. Expect new lint errors: what the old config only warned about, such as bad TSDoc syntax, now fails. A repo with workspaces needs [a little more](#a-repo-with-workspaces).
6. In `.github/workflows/ci.yml`, list the commands CI runs (the first version runs `verify`, and builds the docs of a repo that publishes a package). Open a pull request, and follow [`ci`'s adoption steps](https://github.com/karmaniverous/ci#adopting) for its settings, the first secret scan and the required check.

What `sync` adds sits beside what the repo had, so look for these in steps 4 and 5:

- **`.gitignore`, `.prettierignore` and `.gitattributes`**: delete the old lines that the managed block repeats. To track a file the block ignores, add a `!` line for it below the block, such as `!/src/coverage/`: the block ignores `coverage/`, `dist/` and `docs/` in every folder, and `context/`, `esm/` and `local/` only at the root. In `.gitattributes` too, a line below the block wins over one in it.
- **`typedoc.json`**: put back the settings that are the repo's own, such as `highlightLanguages`, `navigationLinks` and `projectDocuments`. The shared base makes every TypeDoc warning an error. One of those warnings is a clone with no `origin` remote.
- **`knip.config.ts`**: `src/index.ts`, `src/main.tsx` and `src/cli/*/index.ts` are the entries it knows, and the TypeScript files in `src/` and beside `package.json`, and the TypeScript and JavaScript ones in `scripts/`, are the project. A script that a `package.json` script runs is an entry as well. Name anything else under `overrides`, whose keys are package folders (`.` is the root): `entry` for another entry point, such as a script run by hand, `project` for source in another folder, `ignoreBinaries` for a program that npm doesn't install, such as `plantuml`. A file in a `test/` folder is an entry only when its name says it is a test, such as `x.test.ts`.
- **Git hooks**: `lefthook.yml` now reads hook scripts from `repo-tools`, so a script in the repo's own `.lefthook/` no longer runs. Add the repo's hooks to `lefthook.yml` as `commands`.
- **Tests**: Vitest's globals are off, so a test imports `describe`, `it` and `expect` from `vitest`.
- **JavaScript**: `tsc` leaves it alone, since `allowJs` and `checkJs` are off.

To take a new version later, install it, run `npx --no repo-tools sync` and commit both together: `sync --check` fails until the synced files match the installed version.

### A repo with workspaces

`sync` writes the root's files and, in every package, the [scripts](#scripts) and configs the package needs. In step 5, also:

- In the root's `workspaces`, name the packages others depend on first, such as `["packages/core", "packages/*"]`: npm runs a script in the packages in that order, and a package's checks need the ones it imports to be built.
- `docs` is a root script only: docs are built once, from the root. The seeded `typedoc.json` documents every package in `packages/`; if one is private, or only a command, name the others instead.
- Give a package that isn't published but makes releases [what a published one gets to release with](#a-package-that-isnt-on-npm).
- In a package that can't work without another package of the repo, name that one in [`siblings`](#packages-that-need-each-other).
- A package with a command and no `src/index.ts` leaves `entries` out of its `rollup.config.ts`.
- Repo-wide scripts, such as an end-to-end test, stay at the root. Run them from `verify:repo`, or add them to CI's commands.

A package's script that `sync` seeds (`typecheck`, `test`, `build`) is the package's to change, and so is every config file.

## Detection

Nothing is declared. `repo-tools` reads the facts a repo already states:

- **Shape.** A root `package.json` with `workspaces` is the `workspaces` shape; otherwise `root`, where the root is the one package. Workspace patterns resolve as npm resolves them, except for a few edge cases the source documents.
- **Kinds**, which add up:
  - `library`: publishable (not `private`);
  - `service`: the package at `packages/service`;
  - `app`: private and built with Vite (a `vite.config.*` file or a `vite` dependency).
- **`bin`**: a package that declares one gets the CLI checks, without a kind of its own.
- **API**: a package has one to document unless it declares a `bin` and nothing to import (no `exports`, `main`, `module` or `types`). A repo gets a docs build when it publishes a package with an API.
- **Releases**: a package makes them when it is published or has a `release` script.

A published service is both `library` and `service`; a private package with no Vite has no kinds.

A **template package**, one with an undotted `gitignore`, `npmrc` or `nvmrc` beside its `package.json` (npm won't publish the dotted names), gets no synced files and lends no kinds. knip checks it with knip's own defaults; its entry in `createKnipConfig`'s `overrides`, if it has one, is all the config it gets.

```ts
import { detectRepo, formatDetection } from '@karmaniverous/repo-tools';

console.log(formatDetection(await detectRepo()));
// shape: workspaces
//   packages/core (@scope/core): library
//   packages/service (@scope/service): library, service, bin
```

## Presets

The tools are peers: a repo installs `eslint`, `typescript`, `vitest`, `@vitest/coverage-v8`, `prettier`, `knip`, `rollup`, `typedoc`, `typedoc-plugin-mdn-links`, `typedoc-plugin-replace-text`, `rimraf`, `release-it`, `git-cliff`, `@dotenvx/dotenvx` and `lefthook` itself, as devDependencies, at versions inside `repo-tools`' peer ranges (only `prettier` is required). `@vitest/coverage-v8` must be the same version as `vitest`. The TypeScript base names Node's types, so a repo also installs `@types/node`; an `app` also needs `vite` and `jsdom`. The plugins those tools load are `repo-tools`' own dependencies, and a test keeps every peer range inside what each plugin accepts. `@vitest/coverage-v8` and the two TypeDoc plugins are peers rather than dependencies: each must match its tool's version.

| Tool | `repo-tools` ships | The repo's file |
| --- | --- | --- |
| TypeScript | `tsconfig/base.json`, plus `library.json`, `service.json` and `app.json` (JSX and the DOM) to compose after it | `tsconfig.json`: `extends`, `include` |
| TypeDoc | `typedoc/base.json`, with no paths: leaves out what a page marks with `<!-- TYPEDOC_EXCLUDE -->` … `<!-- /TYPEDOC_EXCLUDE -->`, shows each published package's current release under the home page's title, and [wants a comment on everything exported](#documented-properties) | `typedoc.json` at the root: `extends`, `entryPoints`, `out` |
| Prettier | `@karmaniverous/repo-tools/prettier`: single quotes, and Markdown paragraphs on one line | `"prettier": "@karmaniverous/repo-tools/prettier"` in `package.json` |
| ESLint | `createEslintConfig()`: every strict and stylistic type-checked TypeScript rule except `no-non-null-assertion`, no [unchecked type assertions](#type-assertions), TSDoc syntax, sorted imports, Prettier, Vitest rules for tests, every finding an error; options `maxLines` (code lines, not counting blanks and comments), [`justifyTests`](#tests), [`markdownLinks`, `skills`](#instead-of-tests), `ignores`, `rules` (`error` or `off`), `tsconfigRootDir` | `eslint.config.ts` |
| Vitest | `createVitestConfig({ root })`: V8 coverage over `src/` when asked for, with `npx vitest run --coverage`; no tests from `dist/` or `.rollup.cache/`; 30 seconds for a test, a hook and the shutdown, and 10 for `expect.poll`; jsdom for an `app`; any Vitest config merges over it | `vitest.config.ts` |
| Rollup | `createRollupConfig({ entries, bin, plugins })`: ESM and `.d.ts` per entry, a CLI with a shebang per `bin` (`dist/cli/<name>/index.js`), dependencies and peers external; `plugins`, a function, adds the package's own to each JavaScript build | `rollup.config.ts` |
| knip | `createKnipConfig({ root, overrides })`: a workspace per package, entries and project files found by layout, an export used only in its own file accepted; `overrides` merge per workspace directory | `knip.config.ts` |
| release-it + git-cliff | `createReleaseItConfig({ cwd, branch, afterBump, siblings, changelogConfig })`: tag `x.y.z` (or `<folder>/x.y.z` in a workspace package), release only from `branch` (`main` by default), git-cliff changelog and release notes, the package's own `npm run verify` first, npm publish for a `library`, then a `release/<tag>` branch; see [Releasing](#releasing) | `.release-it.ts` |
| Lefthook | `lefthook/base.yml` and its hook scripts: the GitHub-flow branch-name policy and the `[ISSUE]` commit prefix | `lefthook.yml`: `source_dir`, `extends` |

Every factory that cares about kinds (Vitest, release-it) takes an optional `kinds`. Without it, the factory runs Detection as it loads, for the package in the directory it is given (`root` or `cwd`, the current directory by default); a workspaces root gets every package's kinds. Pass the config file's own folder, as the seeded configs do, so detection follows the file wherever the tool runs from:

```ts
// vitest.config.ts
import { createVitestConfig } from '@karmaniverous/repo-tools/vitest';

export default createVitestConfig({ root: import.meta.dirname });
```

ESLint passes when all it finds is warnings, so set your own rules to `error`: `createEslintConfig` refuses `warn` in `rules`, but can't check a block you add after it.

The Vitest, knip and release-it factories return promises, which each tool accepts as a config file's default export. `sync` seeds `eslint.config.ts` and each of these config files once, passing its own folder and no `kinds`, and after that it is the repo's. `sync` also writes `tsdoc.json`, which defines TypeDoc's tags (`@module`, `@category`, …) so the TSDoc lint rule accepts them, whether or not the repo has TypeDoc. The seeded `tsconfig.json` extends `base.json`, and `app.json` too in a repo that is one `app`: add the other kind bases your packages need. An app also adds the folders its build writes, beyond the `dist` they all exclude, to `exclude` there, to `ignores` in `eslint.config.ts`, and to `.gitignore` and `.prettierignore`.

<a id="documented-properties"></a>TypeDoc fails when something exported has no comment, a property included, except one that no source declares, such as a value of a `z.enum`. A package with many such properties can put that off: add `@karmaniverous/repo-tools/typedoc/optional-properties.json` to `extends`, after the base, in the `typedoc.json` of the package itself, and take it out once they have comments. A property whose type is written out as a function still needs its comment. In a repo with workspaces, the root's `typedoc.json` needs it too when the docs cover only that one package.

The Vitest and knip presets expect a package's sources in `src/`. For sources elsewhere, pass the folders in Vitest's `test.coverage.include` and in knip's `overrides` for that package (`project`, and `entry` for the files that nothing imports; [an example](https://github.com/karmaniverous/repo-tools/blob/main/guides/extending.md#a-repo-whose-checks-need-more-than-npm)). `vi.waitFor` and `vi.waitUntil` have no setting for their limit of 1 second: pass a `timeout` where a busy machine could take longer. A repo that gives a test 10 seconds or less should lower `expect.poll.timeout` too, or a poll that never passes ends as a timeout, without its assertion.

### Type assertions

ESLint refuses the assertions that hide a value of the wrong type, in tests too, because code that has one still compiles after the type has changed:

| Refused | By |
| --- | --- |
| `x as unknown as T`, and any other assertion made on an assertion, `as const` included | `repo-tools/no-unchecked-assertion` |
| `x as never` | `repo-tools/no-unchecked-assertion` |
| `{} as T` and `{ a: 1 } as T` | `@typescript-eslint/consistent-type-assertions` |

Give the value its type instead: `const x: T = { … }`, `satisfies T`, a factory that returns a complete `T`, or a schema's `parse`. Where a function needs only part of a large type, let it ask for that part (`Pick<T, 'send'>`). For a test that passes something wrong on purpose, give the value a wider type first: `const kinds: string[] = ['site']`, then `kinds as Kind[]`.

### Tests

With `createEslintConfig({ justifyTests: true })`, ESLint refuses a test that doesn't say in its `meta` which harm it prevents and which bug it catches. [Tests in a repo that uses repo-tools](https://github.com/karmaniverous/repo-tools/blob/main/guides/tests.md) has the details, and how a repo adds harms, in its `AGENTS.md`, and rules of its own.

### Instead of tests

Four checks take the place of whole kinds of test. Each is off until a repo turns it on; [the guide](https://github.com/karmaniverous/repo-tools/blob/main/guides/tests.md#checks-that-replace-tests) shows how.

| Check | Replaces tests that |
| --- | --- |
| `repo-tools check-generated` runs the repo's `generate` script and fails when that changes a file | a generated file is current |
| `writeDeclarations()` writes a module's schemas, constants and export names to a file, for `generate` to call | a limit, default, list or table is what it is |
| `createEslintConfig({ markdownLinks: true })` | links between Markdown files, and to their headings, work |
| `createEslintConfig({ skills: { maxDescription, maxLength } })` | each `SKILL.md` has front matter that an agent can read, is named after its folder, and isn't too long |

## Scripts

`sync` writes the same scripts in every repo, so each does the same thing wherever you are. A script in **bold** is fixed: `sync --check` fails when it is anything else. The rest are written once, and are then yours to change.

| Script | A repo that is one package | The root of a repo with workspaces | Each of its packages |
| --- | --- | --- | --- |
| **`verify`** | every gate below, then `verify:repo` | `verify:root`, each package's `verify`, `docs`, then `verify:repo` | `lint`, `typecheck`, `test`, `build` |
| **`format`**, **`format:fix`** | Prettier over the repo | Prettier over the repo |  |
| **`lint`**, **`lint:fix`** | ESLint | `lint:root`, then each package's | ESLint |
| `typecheck` | `tsc` | `typecheck:root`, then each package's (**fixed**) | `tsc` |
| `test` | Vitest | each package's, after `test:root` if there is one (**fixed**) | Vitest |
| `build` | Rollup, if published | each package's | Rollup, if published |
| `knip`, `sync` | over the repo | over the repo |  |
| **`docs`** | TypeDoc, if published with [an API](#detection) | TypeDoc, if a package is |  |
| `check-siblings` |  |  | [the versions of the repo's other packages it accepts](#packages-that-need-each-other) |
| **`release`**, **`release:pre`**, `changelog` | if it [makes releases](#detection) |  | if published; `changelog` is **fixed** |

In a repo with workspaces, `X:root` covers what is outside the packages, and `X` is `X:root` and then every package's `X`. The packages can be anywhere: `sync` has `lint:root` leave out each one outside `packages/` too. Two seeded files know only `packages/`: add the other packages to `exclude` in `tsconfig.json`, and those with an API to `entryPoints` in `typedoc.json`.

`npm run verify` is the one definition of green: run it before every push. It stops at the first gate that fails (except that npm runs every workspace package's `verify` before it reports one that failed): `sync --check`, `format`, `lint`, `typecheck`, `knip`, `test`, `build`, `docs`, and last `verify:repo`, which holds the repo's own extra gates. Of these only `build`, `docs` and `verify:repo` may be missing from a repo. Each script is plain npm, so `package.json` says exactly what runs, and CI runs whatever commands the repo's [caller](https://github.com/karmaniverous/ci) lists. A package's `verify` runs its steps with `--no-workspaces`, because in a workspace package npm prints an error block of its own for every script that fails. The flag stops that and still names each step.

## Releasing

A release runs from your desktop. Once per clone, copy `.env.local.template` to `.env.local`, which git ignores, and put a GitHub personal access token in it. Then, on an up-to-date `main`, in the folder of the package to release:

```bash
npm run release              # or: npm run release -- minor
npm run release:pre          # a prerelease, from any branch
npm run release:pre -- 1.3.0-0
npm run changelog            # rewrite CHANGELOG.md without releasing
```

`release` loads the token with `dotenvx` and runs `release-it`, which:

1. checks the package: its own `verify` and, in a repo with workspaces, that it accepts the version each package it depends on has in the repo (`repo-tools check-siblings`; [`--fix`](#packages-that-need-each-other) raises a range that stops it), so it can't ship with a range that leaves out the code it was built against, or a published one with a path only this repo can resolve, such as `file:../core` (`*` accepts any version, a prerelease too, as it does for npm);
2. bumps the version, runs the package's [own commands](#after-the-bump), builds a published package again so that the build carries the new version, and writes `CHANGELOG.md`;
3. publishes a `library` to npm;
4. commits (`chore: release v1.2.3`, or `chore: release @scope/core v1.2.3` in a workspace package), tags and pushes, and makes a GitHub release named after the package, such as `core@1.2.3`;
5. pushes a branch at the release, `release/1.2.3` or `release/core/1.2.3`, and returns to the one you were on.

A release's notes cover everything since the last regular release, so a regular release includes what its prereleases brought, and `CHANGELOG.md` then has one section for all of it. A release of a workspace package lists only the commits that touched the package; with none, it says so. Dependency updates (`chore(deps): …`) are listed under their own heading, Dependencies, and a breaking change shows the text of its `BREAKING CHANGE:` footer.

`sync` writes these scripts, and `.release-it.ts`, in every published package, and in a repo that is one private package [with a `release` script](#a-package-that-isnt-on-npm). `sync --check` fails when the `.release-it.ts` of a package that is published, or has a `release` script, doesn't use `createReleaseItConfig()`, or when its `changelog` script doesn't run `repo-tools changelog`.

### A package that isn't on npm

An app, for example, can make GitHub releases and publish nothing. release-it then does all of the above but step 3.

- **In a repo that is one package**, a `release` script says that it makes releases. Set the package's `version` and `repository`, install `release-it`, `git-cliff` and `@dotenvx/dotenvx`, run `npm pkg set scripts.release=release-it`, then `npx --no repo-tools sync`: it writes `.release-it.ts`, `.env.local.template` and the release scripts, that one included. It replaces the `.env.local.template` the repo has, so read the diff for anything of your own in it. A private repo without a `release` script gets none of these.
- **In a repo with workspaces**, `sync` leaves a private package's release to you. Set its `version` and `repository`, and add `.release-it.ts` and the scripts `release`, `release:pre` and `changelog`, copied from a published package or from [`templates/package-library`](https://github.com/karmaniverous/repo-tools/tree/main/templates/package-library) (`{{packageRoot}}` is the way up to the repo root). A repo that publishes nothing also needs the `.env.local.template`, from [`templates/release`](https://github.com/karmaniverous/repo-tools/tree/main/templates/release), and the three tools.

To attach files to the GitHub release, such as an installer, build them after the version is bumped:

```ts
export default createReleaseItConfig({
  cwd: import.meta.dirname,
  afterBump: ['npm run make'],
  overrides: { github: { assets: ['out/make/**/*.exe'] } },
});
```

[`afterBump`](#after-the-bump) runs before anything is committed, tagged or pushed, so a build that fails stops the release with nothing to undo there.

### Before the first release

- **Node.** `release-it` asks for Node 24.15 or later, though everything else here runs on any Node 24. npm only warns when yours is older; `.nvmrc` gives you the newest 24.
- **Older tags.** The changelog and the notes know only tags written `x.y.z`, or `<folder>/x.y.z` in a workspace package. Tags in another form, such as `v1.2.3` or `core-v1.2.3`, are not seen, so the first release's notes would cover the whole history. Add a tag in the new form to the commit of the last release first: `git tag core/1.2.3 'core-v1.2.3^{}'`, then `git push origin core/1.2.3`. That commit must be in the history of the branch you release from. The push runs the workflows as they were at that commit, not the new ones, so check that none of them publishes on such a tag.
- **An existing `CHANGELOG.md`.** The first release rewrites the whole file from git, so keep an old one under another name. It gets a section for each regular release that has a tag in the new form, and one without falls into the next that has.
- **A branch other than `main`.** Pass `branch: 'dev'` to `createReleaseItConfig()`. The shared branch-name hook refuses a commit on any long-lived branch but `main`, and the release commits on the branch, so the repo also needs [a branch policy of its own](https://github.com/karmaniverous/repo-tools/blob/main/guides/extending.md#git-hooks). Add the branch to the caller's `push` branches as well.
- **Another registry.** Set `publishConfig.registry` in the package, such as `https://npm.pkg.github.com`. `release` puts `GITHUB_TOKEN` from `.env.local` in the environment, so the repo's `.npmrc` can sign in with it: `//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}`. GitHub Packages takes only a classic personal access token, here one that can write packages and make releases (`write:packages` and `repo`).
- **A private repo.** git-cliff asks GitHub about the commits, so it needs the token too. `release` gives it; for the changelog alone, run `npx @dotenvx/dotenvx run -f ../../.env.local -- npm run changelog` in the package (`-f .env.local` in a repo that is one package).
- **Options** that the preset has none for go in `overrides`, by section (`git`, `github`, `npm`, `hooks`), as release-it documents them; any other name is an error. A hook you give replaces the generated one, so repeat what it ran.

### After the bump

When a file besides `package.json` carries the version, write it before the build and the release commit:

```ts
export default createReleaseItConfig({
  cwd: import.meta.dirname,
  afterBump: ['npm run openapi'],
});
```

A package with an `openclaw.plugin.json` needs nothing: the version is written into it (`repo-tools plugin-version`).

### Packages that need each other

Below 1.0, `^0.9.0` leaves out `0.10.0`, so once you release one package of the repo, the release of the next one that depends on it stops until its range is raised. In that package's folder:

```bash
npm run check-siblings            # says which ranges leave a package's version out
npm run check-siblings -- --fix   # raises them
npm run check-siblings -- --fix --commit   # raises and commits them
```

`--fix` waits until npm shows each version, raises the range in every dependency field that has it, keeping its `^` or `~`, and runs `npm install` at the repo root to update `package-lock.json`. It then prints the git commands that commit the two files, or runs them with `--commit`: a release refuses uncommitted changes, and never raises a range itself.

- npm can take several minutes to show a new release, so `--fix` looks for it for about 10 minutes. You can stop it with Ctrl+C: until it finds every version, it changes nothing. A package that isn't released yet has to be released first, and a restricted one needs you to sign in to npm. A private package isn't looked for.
- `--commit` commits only those two files, with the message `chore(deps): take <package> <version>`, and leaves everything else as it was. It runs the repo's git hooks and doesn't push. If one of the two files already has a change of yours, it stops before it changes anything. If git refuses the commit, because a hook fails for example, the ranges stay raised, it exits with 1, and it prints the commands to run.
- When `--fix` can't raise a range, it says why and exits with 0, so that npm prints no error block under it. `check-siblings` on its own still fails, and so does the release.
- A package is looked for on the registry that `npm publish` sends it to. If that registry wants a token that only `.env.local` has, run `npx @dotenvx/dotenvx run -f ../../.env.local -- npx --no repo-tools check-siblings --fix`.
- It raises `^x`, `~x` and an exact version. Any other form, such as `^0.8.0 || ^0.9.0`, is left to you, and so is a range for a newer version than the repo has, since your checkout may be behind.

The check covers only the ranges a package has. To stop a release of a package that doesn't list another package of the repo at all, name that one in `siblings`:

```ts
export default createReleaseItConfig({
  cwd: import.meta.dirname,
  siblings: ['@scope/core'],
});
```

Listing it in any of the four dependency fields is enough. A `file:` path is accepted only where nobody installs it: in `devDependencies`, or in a private package. What a published package needs at runtime belongs in the other three fields.

### Another changelog format

`changelogConfig` names a [git-cliff config](https://git-cliff.org/docs/configuration) of your own, relative to the package, for `CHANGELOG.md` and the GitHub release notes:

```ts
export default createReleaseItConfig({
  cwd: import.meta.dirname,
  changelogConfig: '../../cliff.toml',
});
```

`repo-tools changelog --config ../../cliff.toml` uses it outside a release: `npm run changelog -- --config ../../cliff.toml`. Which tags and commits a release covers, and the GitHub repo it links to, still come from `repo-tools`; the config decides how they are sorted and printed. Don't `skip` the releases' own commits (`chore: release …`) in it: git-cliff leaves out a release with no other commit. Give them a group that the body doesn't print, as [the shared config](https://github.com/karmaniverous/repo-tools/blob/main/cliff.toml) does, which is also a good one to start from.

## Synced files

Some files a tool, git or GitHub reads only from the repo. `repo-tools sync` writes them; `repo-tools sync --check` writes nothing and exits non-zero when one differs from what the installed `repo-tools` would write, printing a diff. Every run prints the detection and a result per file.

The templates are real files under [`templates/`](https://github.com/karmaniverous/repo-tools/tree/main/templates), one folder per audience, each at the path it has in a repo:

| Folder | Who gets it |
| --- | --- |
| `base` | every repo |
| `root`, `workspaces` | repos of that shape |
| `library`, `service`, `app` | repos where some package has that kind |
| `api` | repos that publish a package with [an API](#detection) |
| `release` | repos that publish a package, or are one package that [makes releases](#detection) |
| `root-library` | repos that are one published package |
| `workspaces-library` | repos with workspaces that publish a package |
| `root-release` | repos that are one package that makes releases, published or not |
| `root-app` | repos that are one `app` |
| `root-api`, `workspaces-api` | repos of that shape that publish a package with an API |
| `package` | every package of a repo with workspaces |
| `package-library` | every published package of a repo with workspaces |
| `package-api` | those of them with an API |

The tree is the manifest: a file added there is synced with no code change. Paths are relative to the repo root or, in the last three folders, to the package. npm never packs a file named `.gitignore`, `.npmrc` or `.npmignore`, so those templates are stored undotted (`templates/base/gitignore`) and written dotted.

How a file is owned depends on its path (an [extension](#extensions) can also list whole files of its own to seed):

| Ownership | Files | What stays the repo's |
| --- | --- | --- |
| managed block | `.gitattributes`, `.gitignore`, `.prettierignore`, `AGENTS.md` | lines outside the `repo-tools: managed block` markers |
| managed keys | `package.json` | every key, scripts the template doesn't name, and the value of one it names under `scriptDefaults` |
| merged JSON | `.vscode/*.json` | extra keys and array items; the template wins where they meet, and key order is never a difference |
| seeded | each preset's config file (`eslint.config.ts`, `tsconfig.json`, …) and `.github/workflows/ci.yml` | everything, once written |
| whole file | everything else (`.editorconfig`, `.nvmrc`, `CLAUDE.md`, `tsdoc.json`, `.env.local.template`, copilot instructions, …) | nothing |

A managed block, `package.json` scripts and merged JSON compose from every folder the repo gets, in the table's order. `.github/workflows/ci.yml` calls [`karmaniverous/ci`](https://github.com/karmaniverous/ci) with the commands the repo lists. A repo whose own workflow it calls, by its `repository` field, keeps that workflow. Two folders shipping the same whole file is an error; of a seeded file, a repo gets the one from the last of `repo-tools`' folders it has. An [extension](#extensions)'s version of a seeded file wins over `repo-tools`' own. A template may hold only documented tokens: `{{ciMajor}}` is the `karmaniverous/ci` major the caller pins (`1`), and `{{packageRoot}}`, in a package's folders, is the way from the package up to the repo root (`../..`). `{{ignorePackages}}`, in the `workspaces` folders, is the ESLint options that leave the packages out (`--ignore-pattern packages/`, and one for each package elsewhere). `${{ … }}` GitHub expressions are not tokens and are copied as they are; any other `{{…}}` is an error. JSON files are written as the repo's Prettier config formats them; merged JSON is edited in place, value by value, and a key it adds goes first in its object, so the repo's comments survive, beside the keys they annotate, everywhere except inside an array (or a value of another type) that `repo-tools` changes. One exception: a comment at the end of an object's opening-brace line moves onto the last key added to that object.

A file with no managed block gets one at the top, or at the end in Markdown, below the repo's own title. Lines the file already has that repeat a whole template are dropped, so a file that an earlier version synced whole becomes the block. Broken markers (one without the other, two blocks, the end before the start) stop `sync` with an error naming the file, rather than leave stale lines behind. A `scriptDefaults` script or a seeded file that is missing is written again: to opt out, give it a value of your own rather than deleting it.

### Extensions

A package that builds on `repo-tools` layers its own templates after `repo-tools`' and runs the same command. [Extending repo-tools](https://github.com/karmaniverous/repo-tools/blob/main/guides/extending.md) builds one from scratch and says what a layer can and can't change. In short:

```ts
import { fileURLToPath } from 'node:url';

import { createProgram, defineExtension } from '@karmaniverous/repo-tools';

const extension = defineExtension({
  name: '@scope/my-tools',
  // This bin is src/cli/my-tools/index.ts, built to dist/cli/my-tools/index.js
  // by createRollupConfig, which adds the #! line; templates/ is at the root.
  templates: fileURLToPath(new URL('../../../templates', import.meta.url)),
  // Whole files of repo-tools this layer replaces; any other duplicate fails.
  replaces: ['.github/copilot-instructions.md'],
  // Scripts of repo-tools its package.json templates replace, or drop with null.
  replacesScripts: ['release'],
  // Whole files of its own that sync writes once and leaves to the repo.
  seeds: ['deploy.config.json'],
  tokens: { myMajor: '2' },
});

await createProgram({
  extensions: [extension],
  name: 'my-tools',
  version: '1.0.0',
}).parseAsync();
```

An extension's `templates` folder has the same layout as `repo-tools`' own, and must exist. It may not redefine a token an earlier layer defines. `syncRepo({ root, check, extensions })` does the same from code, and `checkExtensions(extensions)` checks an extension's layering (folders, tokens, duplicates, and what `replaces`, `replacesScripts` and `seeds` list) for its own tests, returning every destination the layers write.

## Pack check

`repo-tools pack-check` proves that what npm would publish works for the people who install it. CI runs it once, after the repo's commands; to run it yourself, build first. It packs each publishable package (a `library` that is not a template package) with no lifecycle scripts and fails when:

- `dist` is empty while `files` ships it or an entry names a file in it, or a file that `main`, `module`, `types`, `bin` or `exports` names is not in the tarball;
- the tarball holds a `*.local` file;
- the tarball won't install in a scratch consumer (with the tarballs of the workspace packages it depends on, and its required peers and `@types/node` at the versions the repo has installed);
- the main entry won't load, or a `bin` fails `--help`, without the package's optional peers (`peerDependenciesMeta`);
- the optional peers won't install (no other entry point is then loaded and no types are checked);
- with the optional peers installed too, any other entry point won't load;
- a strict consumer `tsc` (`nodenext`, `skipLibCheck: false`) rejects the types of any typed entry point (one with types and no code is referenced, not imported, so it may hold only `declare module` blocks).

An entry point is loaded once for each file a consumer can reach: the one its `import` conditions reach, through `import()`, and a different one its `require` conditions reach, through `require()`. So both builds of a dual entry are proved, and a failure names the entry, the loader and the file.

`packCheckRepo(root)` does the same from code.

The scratch consumer gets the registries and sign-in settings of the root `.npmrc`, so a package can depend on a private one, or on one from another registry. A line that names an environment variable you haven't set is left out, and your user-level npm config (`~/.npmrc`) then applies; if that has no token either, the check fails with a 401 or 404. For a token in `.env.local`, run `npx @dotenvx/dotenvx run -f .env.local -- npx --no repo-tools pack-check`. [`ci`'s guide](https://github.com/karmaniverous/ci/blob/main/guides/actions.md#private-packages) covers workflows.

## Development

Requires the Node version in `.nvmrc`.

```bash
npm ci
npm run verify
```

This repo runs its own `sync` from source. Its `verify:repo` packs the package and proves what only `repo-tools` promises: every template is in the tarball, the installed bin reports this version and syncs a fresh repo to a clean `sync --check`, and the runtime entry detects a repo. Then, in a sample library and a sample repo with workspaces, it installs the tarball and the peer tools at the versions this repo uses, syncs, runs the sample's own `npm run verify`, and checks its docs home page and its release config. CI is [`karmaniverous/ci`](https://github.com/karmaniverous/ci).

## License

BSD-3-Clause

---

Built for you with ❤️ on Bali! Find more great tools & templates on [my GitHub Profile](https://github.com/karmaniverous).

Need a team that builds like this? [John Galt Services](https://johngalt.id) gets it done fast, right, and for less than you'd expect.
