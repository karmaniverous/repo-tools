---
title: Tests
---

# Tests in a repo that uses repo-tools

A test has to be run, read and changed for as long as it exists. This guide shows how `repo-tools` helps a repo keep only the tests that are worth that, and how a repo extends the checks that make a test unnecessary.

## Before writing one

`npm run verify` runs the compiler, ESLint, knip, `sync --check`, the build and the docs as well as the tests. A bug that one of them catches needs no test. For a kind of bug that one of them could catch, make a stricter type or a schema instead of tests, or propose a lint rule: see [Extending the checks](#extending-the-checks).

## Why a test exists

With `createEslintConfig({ justifyTests: true })`, ESLint refuses a test, in a `*.test.ts` or `*.spec.ts` file, that doesn't say why it exists. It says so in Vitest's `meta`: `harm`, what goes wrong for someone if the bug ships, and `catches`, that bug in one concrete sentence.

```ts
describe('scoped keys', { meta: { harm: 'access' } }, () => {
  it(
    'refuses a path outside the scope',
    { meta: { catches: "a key for one client opens another client's files" } },
    () => { … },
  );
});
```

- Vitest passes a `describe`'s `meta` down, so either field can stand there once for all its tests.
- `harm` is one of the names that the repo's `AGENTS.md` lists: see [Harms](#harms).
- Write both fields in place, as plain text: ESLint doesn't look inside a variable, so a `meta` kept in one counts as missing. Nor does it know a test function imported under a name of its own, such as `dbTest`: import it as `it` or `test`.
- TypeScript knows both fields from the Vitest preset, which the seeded `vitest.config.ts` imports. If a package's tests have a tsconfig of their own that leaves out `vitest.config.ts`, add a file it includes, such as `src/vitest.d.ts`, with `import type {} from '@karmaniverous/repo-tools/vitest';`.

ESLint can tell that both fields are filled in, not that the harm is on the list or that the reason is true. A test that doesn't catch its bug can look fine, so the review looks the harm up in `AGENTS.md` and then tries each new test out:

1. Put the bug that `catches` names into the code, and run the test. If it passes, it doesn't catch what it says: fix it or delete it. This is the step that matters most, because nothing in the text shows it.
2. Run the rest of `verify` without the tests. If something there refuses the bug, write the bug as someone would by accident, without the unused variable or the type error that gave it away. Delete the test only if every likely form of the bug is refused.
3. Run the other tests. If one of them fails too, delete one of the two, or say why both stay.

A `describe` with both fields speaks for every test in it, also for a hundred that `it.each` makes from a table or a folder of files. ESLint can't tell whether each of them earns its place: the review asks which of them would fail alone.

`npx vitest run --coverage` shows which code no test reaches. It is off otherwise, and it is a place to look, not a target: code that no test reaches needs one only for a bug you would mind.

In a repo without `justifyTests`, give the harm and the bug of each new test in the pull request.

## Checks that replace tests

Each of these is off until the repo turns it on.

### Generated files

Give the root a `generate` script that writes every generated file, and check it in `verify:repo`:

```json
{
  "scripts": {
    "generate": "tsx scripts/write-declarations.ts",
    "verify:repo": "repo-tools check-generated"
  }
}
```

In a repo with workspaces, the root's is `npm run generate --workspaces --if-present`, and each package has its own. `check-generated` runs it, names the files that it changed or added, and fails if there are any. They are current from then on: review and commit them. It sees only files that git doesn't ignore, so a generated file has to be committed, and it has to come out the same on every machine: no dates, no absolute paths.

### Settings, limits and tables

A test that a default is 30 repeats the default. Write what the code declares to a file instead, so that every change to it shows in the pull request:

```ts
// scripts/write-declarations.ts
import { writeDeclarations } from '@karmaniverous/repo-tools';

import * as core from '../src/index.ts';

await writeDeclarations('declarations.json', core);
```

The file has every Zod schema as JSON Schema, with its limits and defaults, every constant, list and table, and the name of every export except types. Pass only what isn't in another generated file already.

- Nothing fails when a declaration changes: whoever reviews the pull request sees the line and judges it. A declaration that alone decides access, secrets, deleting data or a live system still needs a test of what it does.
- A schema's own code, such as `refine` and `transform`, isn't in the file. It needs a test if you would mind its bug.

### Documents

`markdownLinks: true` in `createEslintConfig` checks every link from a Markdown file to another file, and to a heading in either. It doesn't open web addresses, and skips a link with a part to fill in, such as `{name}.md` or `$DIR/a.md`.

`skills: {}` checks each `SKILL.md`: front matter in valid YAML, with a `description` and a `name` that is the folder's. `maxDescription` and `maxLength` limit the characters of the description and of the file.

For words that must not appear, such as a private path, ESLint's own `no-restricted-syntax` works on Markdown once either option is on:

```ts
{
  files: ['skills/**/*.md'],
  rules: {
    'no-restricted-syntax': [
      'error',
      // \u002F is a slash, which a selector's regex can't hold.
      { selector: '[value=/\\u002Fsrv\\u002F/]', message: 'No private paths.' },
    ],
  },
}
```

### Imports

To say what a folder may import, turn ESLint's own rule around: refuse whatever isn't on the list.

```ts
{
  files: ['src/browser/**/*.ts'],
  ignores: ['**/*.test.ts'],
  rules: {
    '@typescript-eslint/no-restricted-imports': [
      'error',
      { patterns: [{ regex: '^(?!(\\./.*|zod)$)', message: 'Only zod: this runs in a browser.' }] },
    ],
  },
}
```

Where the list allows only files that the same block covers, it holds for everything the folder reaches, not only for what it names itself. The rule doesn't see `import()`: add a `no-restricted-syntax` selector, `ImportExpression`, where that matters.

## Deleting tests

A deleted test may have been the only one to catch a bug you would mind. Where the tests to delete touch a harm on the list, put the bug they caught into the code and run what is left. If nothing fails, keep one test for it, at least until a person approves a rule that replaces it. Have someone other than the author of the deletion look for such bugs as well.

## Harms

The list of harms lives in `AGENTS.md` at the repo's root, and nowhere else. `sync` writes the shared harms in its block, under "Harms". The repo's own go outside the block, under a heading of the same name:

```text
## Harms

- `missed-deadline`: someone hears of a deadline too late to meet it. Prompted by 1.4.0, which sent its reminders a day late.

## Harms we accept

- A label in the admin page is misspelled: we see it soon, and it costs nothing.
```

When it is unclear whether a bug would matter, Claude or another agent asks a person, and keeps the answer in one of these two sections. A no is worth keeping too: nobody has to ask again.

## Extending the checks

A repo adds lint rules in its own `eslint.config.ts`, without a change to `repo-tools`:

```ts
export default createEslintConfig({
  justifyTests: true,
  rules: {
    // Two jobs ended before their last log lines were written.
    'no-restricted-properties': [
      'error',
      { object: 'process', property: 'exit', message: 'Set process.exitCode.' },
    ],
  },
  tsconfigRootDir: import.meta.dirname,
});
```

`rules` are for TypeScript files; add a block after the config for anything else. ESLint replaces a rule's options rather than merging them, so before setting a rule that the shared level sets too, look up its options with `npx eslint --print-config <file>` and repeat the ones to keep.

Claude and other agents propose a rule or a harm, and a person approves it before it is applied. The proposal says what happened that the present checks don't cover. For a rule, that then goes in a comment beside it. The pull request lists each one separately.

A harm or a rule belongs to the repo that needs it. When several repos have added the same one, propose moving it into `repo-tools`, for a person to approve as well. Propose removing one that hasn't earned its place.
