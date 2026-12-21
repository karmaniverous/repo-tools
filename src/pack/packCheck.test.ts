import { mkdir, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { forbiddenPatterns, packCheck, packCheckRepo } from './packCheck.ts';

const repo = useTempRepos();

const typescript = resolve(
  import.meta.dirname,
  '../../node_modules/typescript',
);

const zod = resolve(import.meta.dirname, '../../node_modules/zod');

const nodeTypes = resolve(
  import.meta.dirname,
  '../../node_modules/@types/node',
);

/** A fixture repo; `typescript: true` links this repo's TypeScript into it. */
const fixture = async (files: RepoFiles, withTypescript = true) => {
  const root = await repo(files);
  if (withTypescript) {
    await mkdir(join(root, 'node_modules'), { recursive: true });
    await symlink(
      typescript,
      join(root, 'node_modules', 'typescript'),
      'junction',
    );
  }
  return root;
};

const library = (over: object = {}): RepoFiles => ({
  'package.json': {
    name: 'fixture-lib',
    version: '1.0.0',
    type: 'module',
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
    },
    bin: { fixture: './dist/cli.js' },
    files: ['dist'],
    ...over,
  },
  'dist/index.js': 'export const answer = 42;\n',
  'dist/index.d.ts': 'export declare const answer: number;\n',
  'dist/cli.js': "console.log('usage: fixture');\n",
});

const problems = async (root: string) => {
  const lines: string[] = [];
  const results = await packCheck({
    root,
    dirs: ['.'],
    log: (l) => lines.push(l),
  });
  return { problems: results.flatMap((r) => r.problems), lines };
};

describe('packCheck', { timeout: 120_000 }, () => {
  it('passes a sound library, with a types-only entry, and reports it', async () => {
    const root = await fixture(
      library({
        exports: {
          '.': { types: './dist/index.d.ts', default: './dist/index.js' },
          './types': { types: './dist/index.d.ts' },
        },
      }),
    );
    expect(await problems(root)).toEqual({
      problems: [],
      lines: ['pack check: fixture-lib: ok'],
    });
  });

  it("typechecks with Node's types when the package brings them", async () => {
    const declaration = 'export declare const env: NodeJS.ProcessEnv;\n';
    const withTypes = await fixture({
      ...library({
        dependencies: {
          '@types/node': `file:${nodeTypes.replaceAll('\\', '/')}`,
        },
      }),
      'dist/index.d.ts': declaration,
    });
    expect((await problems(withTypes)).problems).toEqual([]);
    const without = await fixture({
      ...library(),
      'dist/index.d.ts': declaration,
    });
    expect((await problems(without)).problems).toEqual([
      expect.stringMatching(/Cannot find namespace 'NodeJS'/),
    ]);
  });

  it('loads an entry only require reaches with require', async () => {
    const root = await fixture({
      'package.json': {
        name: 'cjs-lib',
        version: '1.0.0',
        exports: { '.': { require: './dist/index.cjs' } },
        files: ['dist'],
      },
      'dist/index.cjs': 'module.exports = { answer: 42 };\n',
    });
    expect((await problems(root)).problems).toEqual([]);
  });

  it('loads the main entry without its optional peers, and the other entries with them', async () => {
    const optionalPeer = {
      peerDependencies: { zod: '*' },
      peerDependenciesMeta: { zod: { optional: true } },
      bin: undefined,
    };
    const withPeer = async (files: RepoFiles) => {
      const root = await fixture(files);
      await symlink(zod, join(root, 'node_modules', 'zod'), 'junction');
      return root;
    };
    const sound = await withPeer({
      ...library({
        ...optionalPeer,
        exports: { '.': './dist/index.js', './extra': './dist/extra.js' },
      }),
      'dist/extra.js': "export { z } from 'zod';\n",
    });
    expect((await problems(sound)).problems).toEqual([]);
    const needsPeer = await withPeer({
      ...library({ ...optionalPeer, exports: './dist/index.js' }),
      'dist/index.js': "export { z } from 'zod';\n",
    });
    expect((await problems(needsPeer)).problems).toEqual([
      expect.stringMatching(
        /^an entry point won't load without its optional peers:\nfixture-lib: Cannot find package 'zod'/,
      ),
    ]);
    const cliNeedsPeer = await withPeer({
      ...library({
        ...optionalPeer,
        exports: './dist/index.js',
        bin: { fixture: './dist/cli.js' },
      }),
      'dist/cli.js': "import 'zod';\nconsole.log('usage');\n",
    });
    expect((await problems(cliNeedsPeer)).problems).toEqual([
      expect.stringMatching(
        /^fixture --help fails:\n.*Cannot find package 'zod'/s,
      ),
    ]);
  });

  it('reports optional peers that will not install, keeping what it found before', async () => {
    const root = await fixture({
      ...library({
        peerDependencies: { zod: '*' },
        peerDependenciesMeta: { zod: { optional: true } },
      }),
      'dist/cli.js': 'process.exit(1);\n',
      // no such zod version exists: npm fails online with ETARGET, offline with a network error
      'node_modules/zod/package.json': { version: '0.0.0-no-such-version' },
    });
    const found = (await problems(root)).problems;
    expect(found).toHaveLength(2);
    expect(found[0]).toMatch(/^fixture --help fails:/);
    expect(found[1]).toMatch(/^the optional peers do not install: /);
  });

  it('fails an empty dist and a file the manifest names but does not pack', async () => {
    const empty = await fixture({ 'package.json': library()['package.json'] });
    expect((await problems(empty)).problems).toEqual([
      'dist is empty: build before the pack check',
    ]);
    const missing = await fixture(
      library({ exports: { '.': './dist/index.js', './x': './dist/x.js' } }),
    );
    expect((await problems(missing)).problems).toEqual([
      'the manifest names dist/x.js, which is not packed',
    ]);
  });

  it('fails a packed *.local file and a file matching ci.pack.forbidden', async () => {
    const root = await fixture({
      ...library({ ci: { pack: { forbidden: ['**/*.map'] } } }),
      'dist/.env.local': 'SECRET=1\n',
      'dist/index.js.map': '{}\n',
    });
    const { problems: found, lines } = await problems(root);
    expect(found).toEqual([
      'dist/.env.local is packed but forbidden',
      'dist/index.js.map is packed but forbidden',
    ]);
    expect(lines).toEqual([
      'pack check: fixture-lib: failed\n  dist/.env.local is packed but forbidden\n  dist/index.js.map is packed but forbidden',
    ]);
  });

  it('fails an entry point that throws as it loads', async () => {
    const root = await fixture({
      ...library(),
      'dist/index.js': "throw new Error('boom at load');\n",
    });
    const [problem] = (await problems(root)).problems;
    expect(problem).toMatch(
      /^an entry point won't load:\nfixture-lib: boom at load$/,
    );
  });

  it('fails a bin whose --help exits non-zero', async () => {
    const root = await fixture({
      ...library(),
      'dist/cli.js': "console.error('no help here'); process.exit(2);\n",
    });
    expect((await problems(root)).problems).toEqual([
      'fixture --help fails:\nno help here',
    ]);
  });

  it("fails types a strict consumer's tsc rejects, and typed entries with no TypeScript", async () => {
    const broken = await fixture({
      ...library(),
      'dist/index.d.ts': 'export declare const answer: Missing;\n',
    });
    const [problem] = (await problems(broken)).problems;
    expect(problem).toMatch(
      /^a strict consumer's tsc fails:\n.*Cannot find name 'Missing'/s,
    );
    const untyped = await fixture(library(), false);
    expect((await problems(untyped)).problems).toEqual([
      'typescript is not installed, so the typed entry points cannot be checked',
    ]);
  });

  it('fails a tarball that will not install', async () => {
    const root = await fixture(
      library({ dependencies: { gone: 'workspace:*' } }),
    );
    const [problem] = (await problems(root)).problems;
    expect(problem).toMatch(/^the tarball does not install: /);
  });

  it('checks every publishable workspace package, installing the siblings each depends on', async () => {
    const root = await fixture({
      'package.json': {
        name: 'mono',
        private: true,
        workspaces: ['packages/*'],
      },
      'packages/app/package.json': { name: 'app', private: true },
      ...Object.fromEntries(
        Object.entries(
          library({ name: 'a', dependencies: { b: '1.0.0' }, bin: undefined }),
        ).map(([k, v]) => [`packages/a/${k}`, v]),
      ),
      'packages/a/dist/index.js': "export { answer } from 'b';\n",
      'packages/a/dist/index.d.ts': "export { answer } from 'b';\n",
      ...Object.fromEntries(
        Object.entries(library({ name: 'b', bin: undefined })).map(([k, v]) => [
          `packages/b/${k}`,
          v,
        ]),
      ),
    });
    const lines: string[] = [];
    const results = await packCheckRepo(root, (l) => lines.push(l));
    expect(results).toEqual([
      { dir: 'packages/a', name: 'a', problems: [] },
      { dir: 'packages/b', name: 'b', problems: [] },
    ]);
    expect(lines).toEqual(['pack check: a: ok', 'pack check: b: ok']);
  });
});

describe('forbiddenPatterns', () => {
  it('adds the repo patterns after *.local, and rejects an unknown ci.pack key', async () => {
    expect(
      await forbiddenPatterns(
        await repo({ 'package.json': { ci: { pack: { forbidden: ['a'] } } } }),
      ),
    ).toEqual(['**/*.local', 'a']);
    expect(await forbiddenPatterns(await repo({ 'package.json': {} }))).toEqual(
      ['**/*.local'],
    );
    await expect(
      forbiddenPatterns(
        await repo({ 'package.json': { ci: { pack: { forbid: ['a'] } } } }),
      ),
    ).rejects.toThrow(/package\.json/);
  });
});
