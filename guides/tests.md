---
title: Tests
---

# Tests in a repo that uses repo-tools

A test has to be run, read and changed for as long as it exists. This guide shows how `repo-tools` helps a repo keep only the tests that are worth that, and how a repo extends the checks that make a test unnecessary.

## Before writing one

`npm run verify` runs the compiler, ESLint, knip, `sync --check`, the build and the docs as well as the tests. A bug that one of them catches needs no test. For a kind of bug that one of them could catch, make a stricter type or a schema instead of tests, or propose a lint rule: see [Extending the checks](#extending-the-checks).

## Why a test exists

With `createEslintConfig({ justifyTests: {} })`, ESLint refuses a test, in a `*.test.ts` or `*.spec.ts` file, that doesn't say why it exists. It says so in Vitest's `meta`: `harm`, what goes wrong for someone if the bug ships, and `catches`, that bug in one concrete sentence.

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
- `harm` is one of a fixed list, which ESLint names when a test has none of them. The shared ones and their meanings are in [`testHarms.ts`](https://github.com/karmaniverous/repo-tools/blob/main/src/presets/testHarms.ts).
- Write both fields in place, as plain text: ESLint doesn't look inside a variable, so a `meta` kept in one counts as missing. Nor does it know a test function imported under a name of its own, such as `dbTest`: import it as `it` or `test`.
- TypeScript knows both fields from the Vitest preset, which the seeded `vitest.config.ts` imports. If a package's tests have a tsconfig of their own that leaves out `vitest.config.ts`, add a file it includes, such as `src/vitest.d.ts`, with `import type {} from '@karmaniverous/repo-tools/vitest';`.

ESLint can tell that a reason is there, not that it is true. That is for the review, which tries to get rid of each new test:

1. Put the bug that `catches` names into the code.
2. Run the rest of `verify` without the tests. If something complains, delete the test.
3. Run the test. If it passes, delete it: it doesn't catch what it says.
4. Run the other tests. If one of them fails too, delete one of the two, or say why both stay.

`npx vitest run --coverage` shows which code no test reaches. It is off otherwise, and it is a place to look, not a target: code that no test reaches needs one only for a bug you would mind.

In a repo without `justifyTests`, give the harm and the bug of each new test in the pull request.

## Extending the checks

A repo extends the checks in its own `eslint.config.ts`, without a change to `repo-tools`:

```ts
export default createEslintConfig({
  justifyTests: {
    harms: {
      // 1.4.0 billed two clients twice; nothing on the shared list fits.
      'wrong-invoice': 'a client is billed the wrong amount',
    },
  },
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

- **Harms** are added to the shared ones, each with what it means. A name that is already shared is an error, so when a harm moves into the shared list, ESLint tells the repo to take out its own.
- **Rules** in `rules` are for TypeScript files; add a block after the config for anything else. ESLint replaces a rule's options rather than merging them, so before setting a rule that the shared level sets too, look up its options with `npx eslint --print-config <file>` and repeat the ones to keep.

Claude and other agents propose an extension, and a person approves it before it is applied. The proposal says what happened that the present checks don't cover. Once approved, that goes in a comment beside the extension, and the pull request lists the extension separately.

An extension belongs to the repo that needs it. When several repos have added the same one, propose moving it into `repo-tools`, for a person to approve as well. Propose removing an extension that hasn't earned its place.
