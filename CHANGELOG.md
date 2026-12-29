# Changelog

All notable changes to this project will be documented in this file.

## [0.5.0] - 2026-12-29

### 🚀 Features

- Sync sets up releases, and an app's tsconfig.json, in a private repo that is one package
- The shared ESLint config bans unchecked type assertions
- A lint rule that wants every test to say why it exists
- Vitest measures coverage only when asked to
- Keep the harms a test may prevent in AGENTS.md alone
- Outage and unwanted-run are shared harms

### 🐛 Bug Fixes

- One rule for whose releases sync sets up, and docs for a safer installer build
- CreateEslintConfig can be used twice in one config
- An assertion on `as const` is refused too
- Justify-tests follows renamed tests, and the guide says how to use it
- Justify-tests checks tests built on an imported fixture

### 📚 Documentation

- Type assertions come last in Presets, with the limits of @ts-expect-error
- Check a test by its bug, and a deletion by what it caught
- Name one place for the harms, and who approves a rule

### 🧪 Testing

- A private repo's changelog script is sync's to write

## [0.4.2] - 2026-12-24

### 🚀 Features

- Check-siblings --fix waits for npm, and explained failures stay clean
- Check-siblings --fix --commit commits what it raised

### 🐛 Bug Fixes

- End quietly on Ctrl+C while waiting for npm
- Hear a Ctrl+C during the first look at npm, and say how to finish
- Npx never downloads another package named repo-tools or dotenvx

### 🧪 Testing

- Cover what mutants of --commit survived
- Split the tests of --fix from those of --commit

## [0.4.1] - 2026-12-24

### 🚀 Features

- Check-siblings --fix raises the ranges and updates the lockfile

### 🐛 Bug Fixes

- Ask the registry npm publishes to, and survive a bad range
- Print commit commands that take a new or ignored lockfile
- Print no commit command when there is nothing to commit

### 🧪 Testing

- Leave a sibling with no version alone

### ⚙️ Chores

- [**breaking**] Require Node 24

Node 22 is no longer supported.



## [0.4.0] - 2026-12-23

### 🚀 Features

- Ask for a comment on every exported property

### 🐛 Bug Fixes

- Lint each workspace once, and take knip settings for a template package
- Ignore the Rollup config plugin only where nothing lists it
- Sort and quote the folders the root's lint leaves out
- Quote an ignored folder unless its name is plain
- Know a property with no source wherever TypeDoc runs

### 📚 Documentation

- Say which properties the exemption leaves in

### 🧪 Testing

- Give each fixture registry a path of its own
- Fail when a property no source declares is asked for a comment

### ⚙️ Chores

- Merge main (0.3.2)

## [0.3.2] - 2026-12-23

### 🐛 Bug Fixes

- Give tests 30 seconds, so a busy machine doesn't fail them

### 📚 Documentation

- Say what a short test limit does to expect.poll

## [0.3.1] - 2026-12-23

### 🐛 Bug Fixes

- Have knip check JavaScript scripts and test folders, and space the changelog's releases
- Accept * for a prerelease sibling, and refuse an unknown section in overrides

## [0.3.0] - 2026-12-23

### 🚀 Features

- Close the gaps that adopting repos and an extension found

### 🐛 Bug Fixes

- Close what the review found
- Check each types-only entry alone, and word the sibling message for every case
- Say why a sibling's path is refused

### 🔨 Refactoring

- Give git-cliff's context a module and tests of its own

### 📚 Documentation

- Say what the test limits do

### 🧪 Testing

- Check the message for a sibling with no version
- Give slow machines time to run the tests

## [0.2.0] - 2026-12-23

### 🚀 Features

- Fit the Rollup, Vitest and knip presets to a repo with workspaces
- List dependency updates in the changelog
- Show a breaking change's footer text in the changelog
- Let an extension replace scripts, seed files and name its command

### 🐛 Bug Fixes

- Leave the PlantUML folders in .vscode/settings.json to each repo
- Keep tests out of the Rollup compile, and report a package's own circular imports
- Allow commits on a workspace package's release branch
- Close what the review found
- Check a spelled-out package.json against the scripts its package gets

### 📚 Documentation

- Correct where the changelog lists dependency updates
- A guide to extending repo-tools, and what adopting and releasing left out
- Fix what the review found
- Correct what the second review found

### 🧪 Testing

- Give the Rollup preset's compiling tests time on a slow runner
- Check that a build's other warnings are still reported
- Check that a breaking change with no footer is listed once

## [0.1.0] - 2026-12-22

### 🚀 Features

- Create repo-tools with repo detection and its own CI
- *(detect)* Recognise template packages by their undotted files
- *(sync)* Templates tree, sync --check and the extension API
- *(sync)* Export checkExtensions for an extender's tests; document the new rules
- Presets and factories, seeded configs, peer-range and script-portability tests
- Add verify, verify --ci and the pack check
- *(sync)* Make verify a canonical script
- *(sync)* Write the ci caller, and TypeDoc's tags without needing TypeDoc
- The release-it process of the other repos: dotenvx, release branches, release scripts
- Npm-script verify, templates for every package, releases per package
- Make every lint finding an error, with every strict rule on

### 🐛 Bug Fixes

- *(detect)* Resolve workspace patterns with npm's ordering
- *(lint)* Fail the lint gate on warnings
- *(pack-check)* Run npm and node without a shell
- *(detect)* Port npm's workspace pattern resolution
- *(pack-check)* Refuse an npm_execpath that is not npm's CLI
- *(detect)* Resolve workspaces on npm's own glob and minimatch
- *(detect)* Never match the root through an emptied pattern
- *(detect)* Carry the ISC notice and state where npm parity ends
- *(sync)* Keep package.json key order when writing scripts
- *(sync)* Edit merged JSON in place so the repo's comments survive; test plan directly
- *(sync)* Fail on broken block markers, settle leading blank lines, append Markdown blocks
- *(sync)* Fail when an extension's templates folder is missing
- *(sync)* Edit merged JSON leaf by leaf so comments in nested objects survive
- *(sync)* Find indented block markers; pin Markdown block idempotence
- *(sync)* Insert merged JSON keys first so end-of-line comments stay put
- *(sync)* Keep added merged JSON keys in template order
- Ask git where a release-it package sits, so another spelling of its path (a Windows short name, a symlink) is not taken for a workspace
- Detect kinds without reading anything above the repo
- The lefthook hooks pass a new repo's first commit, quietly
- Seeded configs detect from their own folder; repo-tools lints itself at 300 lines a file
- *(pack-check)* Import c12 by file URL, so the release-it proof runs on Windows
- *(pack)* Fail an empty dist that files ships, beside other problems
- *(verify)* Leave a template package's docs script alone
- *(pack)* Load require-only entries with require, and prove the main entry without optional peers
- *(pack)* Report optional peers that won't install, and test bins without them
- *(pack)* Load both builds of a dual entry and name the file that fails
- *(pack)* Match module-sync for require(), and share scratch install flags
- *(sync)* Keep an own-command script only with the template's arguments
- *(sync)* Compare an own-command script's arguments word by word
- *(sync)* Enforce an own-command script whose repo value is blank or only its arguments
- Give a release that follows prereleases its full notes
- Read every form of a GitHub repository, and only GitHub's
- Match a package folder's special characters as they are in release tags
- Let a version follow release:pre
- Keep each package's typecheck, and list a release with no changes
- Report a changelog script that isn't repo-tools changelog
- Accept repo-tools changelog with options
- Close the gaps that let ESLint findings pass
- Treat *.spec files as tests in every preset
- Allow non-null assertions

### 🔨 Refactoring

- *(detect)* Drop workspace pattern code the glob already covers
- *(sync)* Reuse parseOrThrow for package templates
- Read the release-it package manifest with the shared reader; README says which factories return promises
- One rule for which packages are published
- Read the GitHub repo of a package in one place

### 📚 Documentation

- Link the templates folder so TypeDoc can resolve it
- *(sync)* Name the key an opening-brace comment moves to, and pin it
- Describe extenders without naming a private package
- Say where detection stops without .git, that maxLines counts code lines, and that release-it's cwd is its run directory
- Exact wording for release-it's cwd, detection's boundary and errors, and the Vitest row
- DetectKindsAt names every manifest it can throw on
- Standardize README footer
- Document verify and the pack check
- Describe the pack check's optional-peer and require-only rules
- List the optional-peer install failure and dual entries in the pack check
- State what the pack check skips when optional peers fail to install
- How a repo adopts repo-tools
- The build script, and what a repo with workspaces adds
- Say what a package's Vitest config is
- Say which lint errors to expect when adopting

### 🧪 Testing

- *(sync)* Kill the mutants the first pass left alive
- Cover detection from a nested workspaces root, the vitest root, outDir for CLIs and the release-it default directory
- Check the peers that name each other meet our ranges
- Pin which workflow a caller is recognised by
- Run the hooks with Git's Bash on Windows, not WSL's
- Keep git out of the linked node_modules on Windows

### 🔧 Build & CI

- Take the current Node version from .nvmrc
- Run repo-tools' own gates through npm run verify

### ⚙️ Chores

- Sync repo-tools' own files and check them in CI
- Drop a knip ignore the lefthook config now makes unneeded
- Sync AGENTS.md

### 💼 Other

- Initial commit
- Added .env template
