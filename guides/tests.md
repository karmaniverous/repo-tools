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
