import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { testLayer } from '../testing/layer.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { syncWithLayers } from './syncRepo.ts';

const repo = useTempRepos();

const start = '# --- repo-tools: managed block start (do not edit) ---';
const end = '# --- repo-tools: managed block end ---';

/** One template of each ownership, plus a kind folder and a shape folder. */
const templates: RepoFiles = {
  'templates/base/CLAUDE.md': 'See AGENTS.md.\n',
  'templates/base/gitignore': 'node_modules/\n',
  'templates/library/gitignore': 'dist/\n',
  'templates/service/gitignore': 'service-only/\n',
  'templates/base/package.json': JSON.stringify({
    scripts: { lint: 'eslint .' },
    scriptDefaults: { test: 'vitest run' },
  }),
  'templates/base/.vscode/settings.json': '{ "a": true, "list": ["x"] }',
  'templates/base/tsconfig.json': '{ "extends": "x" }\n',
  'templates/workspaces/only-workspaces.md': 'w\n',
  'templates/base/.github/workflows/ci.yml':
    'uses: karmaniverous/ci/.github/workflows/ci.yml@v{{ciMajor}}\ngroup: ${{ github.ref }}\n',
};

const setup = async (files: RepoFiles) => {
  const layer = testLayer(await repo(templates));
  const root = await repo({
    'package.json': { name: 'lib' },
    '.release-it.ts': 'export default createReleaseItConfig();\n',
    ...files,
  });
  const read = (path: string) => readFile(join(root, path), 'utf8');
  const sync = (check: boolean) => syncWithLayers(root, check, [layer]);
  return { root, read, sync };
};

const statuses = (report: Awaited<ReturnType<typeof syncWithLayers>>) =>
  Object.fromEntries(report.results.map((r) => [r.dest, r.status]));

describe('syncWithLayers', () => {
  it('writes every file a root library gets, then --check is clean', async () => {
    const { read, sync } = await setup({});
    const written = await sync(false);
    expect(statuses(written)).toEqual({
      '.github/workflows/ci.yml': 'created',
      '.gitignore': 'created',
      '.vscode/settings.json': 'created',
      'CLAUDE.md': 'created',
      'package.json': 'updated',
      'tsconfig.json': 'created',
    });
    expect(written.ok).toBe(true);
    expect(await read('.gitignore')).toBe(
      `${start}\nnode_modules/\ndist/\n${end}\n`,
    );
    expect(await read('.github/workflows/ci.yml')).toBe(
      'uses: karmaniverous/ci/.github/workflows/ci.yml@v1\ngroup: ${{ github.ref }}\n',
    );
    expect(JSON.parse(await read('package.json'))).toEqual({
      name: 'lib',
      scripts: { lint: 'eslint .', test: 'vitest run' },
    });
    const checked = await sync(true);
    expect(checked.ok).toBe(true);
    expect(new Set(Object.values(statuses(checked)))).toEqual(
      new Set(['unchanged']),
    );
  });

  it('reports what --check would write, with a diff, and writes nothing', async () => {
    const { read, sync } = await setup({
      'CLAUDE.md': 'Mine.\n',
      '.gitignore': `${start}\nold/\n${end}\n`,
    });
    const report = await sync(true);
    expect(report.ok).toBe(false);
    expect(statuses(report)).toMatchObject({
      'CLAUDE.md': 'differs',
      '.gitignore': 'differs',
      'tsconfig.json': 'missing',
      'package.json': 'differs',
    });
    const claude = report.results.find((r) => r.dest === 'CLAUDE.md');
    expect(claude?.diff).toContain('-Mine.\n+See AGENTS.md.');
    expect(await read('CLAUDE.md')).toBe('Mine.\n');
  });

  it('ignores the repo’s own lines, keys, scripts and seeded edits', async () => {
    const { root, read, sync } = await setup({});
    await sync(false);
    const write = (path: string, text: string) =>
      writeFile(join(root, path), text);
    await write('.gitignore', `mine/\n${await read('.gitignore')}local/\n`);
    await write(
      '.vscode/settings.json',
      '{\n  // mine\n  "list": ["x", "mine"],\n  "mine": 1,\n  "a": true,\n}\n',
    );
    await write(
      'package.json',
      JSON.stringify({
        name: 'lib',
        private: false,
        scripts: { test: 'jest', lint: 'eslint .', build: 'rollup' },
      }),
    );
    await write('tsconfig.json', '{ "mine": true }\n');
    await write('CLAUDE.md', 'See AGENTS.md.\r\n');
    const checked = await sync(true);
    expect(checked.results.filter((r) => r.status !== 'unchanged')).toEqual([]);
    expect(checked.ok).toBe(true);
  });

  it('edits merged JSON in place: the repo’s keys stay, its array items follow the template’s', async () => {
    const { read, sync } = await setup({
      '.vscode/settings.json': '{ "mine": 1, "list": ["mine"], "a": false }',
    });
    expect(statuses(await sync(false))['.vscode/settings.json']).toBe(
      'updated',
    );
    expect(await read('.vscode/settings.json')).toBe(
      '{ "mine": 1, "list": ["x", "mine"], "a": true }\n',
    );
  });

  it('keeps the repo’s comments in merged JSON and its package.json key order', async () => {
    const { read, sync } = await setup({
      '.vscode/settings.json':
        '{\n  // why we keep this: see issue 12\n  "mine": 1,\n  "a": false\n}\n',
      'package.json': JSON.stringify({
        name: 'lib',
        version: '1.0.0',
        scripts: { build: 'x' },
        exports: './dist/index.js',
      }),
    });
    await sync(false);
    expect(await read('.vscode/settings.json')).toBe(
      '{\n  "list": ["x"],\n  // why we keep this: see issue 12\n  "mine": 1,\n  "a": true\n}\n',
    );
    expect(
      Object.keys(JSON.parse(await read('package.json')) as object),
    ).toEqual(['name', 'version', 'scripts', 'exports']);
    expect((await sync(true)).ok).toBe(true);
  });

  it('skips a package.json the repo does not have', async () => {
    const layer = testLayer(
      await repo({
        'templates/workspaces/packages/service/package.json':
          '{"scripts":{"a":"b"}}',
      }),
    );
    const root = await repo({ 'package.json': { workspaces: [] } });
    const report = await syncWithLayers(root, true, [layer]);
    expect(report.results).toEqual([
      {
        dest: 'packages/service/package.json',
        ownership: 'managed-keys',
        status: 'skipped',
        note: 'no file to manage',
      },
    ]);
    expect(report.ok).toBe(true);
  });

  it('writes nothing inside a template package, and takes no kinds from it', async () => {
    const layer = testLayer(
      await repo({
        'templates/base/packages/template/README.md': 'x\n',
        'templates/base/packages/templates.md': 'x\n',
        'templates/library/lib.md': 'x\n',
      }),
    );
    const root = await repo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/template/package.json': { name: 'tpl' },
      'packages/template/gitignore': '',
    });
    expect((await syncWithLayers(root, false, [layer])).results).toEqual([
      {
        dest: 'packages/template/README.md',
        ownership: 'whole',
        status: 'skipped',
        note: 'inside template package packages/template',
      },
      { dest: 'packages/templates.md', ownership: 'whole', status: 'created' },
    ]);
  });

  it('writes nothing at all into a root template package', async () => {
    const layer = testLayer(await repo(templates));
    const root = await repo({
      'package.json': { name: 'tpl' },
      nvmrc: '24\n',
    });
    const report = await syncWithLayers(root, false, [layer]);
    expect(new Set(report.results.map((r) => r.status))).toEqual(
      new Set(['skipped']),
    );
    expect(report.results.length).toBeGreaterThan(0);
  });

  it.each([true, false])(
    'leaves the workflow the caller calls alone in its own repo (check: %s)',
    async (check) => {
      const own = 'on: workflow_call\n';
      const { read, sync } = await setup({
        'package.json': { name: 'ci', repository: 'github:Karmaniverous/ci' },
        '.github/workflows/ci.yml': own,
      });
      const report = await sync(check);
      expect(
        report.results.find((r) => r.dest === '.github/workflows/ci.yml'),
      ).toMatchObject({
        status: 'skipped',
        note: 'the workflow it calls is this file',
      });
      expect(await read('.github/workflows/ci.yml')).toBe(own);
    },
  );

  it('writes the caller to another repo of the same owner', async () => {
    const { sync } = await setup({
      'package.json': { name: 'x', repository: 'github:karmaniverous/ci-x' },
    });
    expect(statuses(await sync(false))['.github/workflows/ci.yml']).toBe(
      'created',
    );
  });

  it('leaves a caller the repo already has alone', async () => {
    const { sync } = await setup({
      '.github/workflows/ci.yml':
        'uses: karmaniverous/ci/.github/workflows/ci.yml@v2\n',
    });
    expect(statuses(await sync(true))['.github/workflows/ci.yml']).toBe(
      'unchanged',
    );
  });

  it('shows each script it replaces or adds', async () => {
    const { sync } = await setup({
      'package.json': { name: 'lib', scripts: { lint: 'eslint . && mine' } },
    });
    const { results } = await sync(false);
    const shown = results.filter((r) => r.diff !== undefined);
    expect(shown.map((r) => [r.dest, r.status])).toEqual([
      ['package.json', 'updated'],
    ]);
    expect(shown[0].diff?.split('\n')).toEqual(
      expect.arrayContaining([
        '-"lint": "eslint . && mine"',
        '+"lint": "eslint ."',
        '+"test": "vitest run"',
      ]),
    );
  });

  it('syncs each workspace package', async () => {
    const layer = testLayer(
      await repo({
        'templates/package/package.json': '{"scripts":{"lint":"eslint ."}}',
        'templates/package-library/up.md': '{{packageRoot}}/x\n',
      }),
    );
    const root = await repo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/core/package.json': { name: 'core' },
      'packages/core/.release-it.ts': 'createReleaseItConfig()',
      'packages/web/package.json': { name: 'web', private: true },
    });
    expect(statuses(await syncWithLayers(root, false, [layer]))).toEqual({
      'packages/core/package.json': 'updated',
      'packages/core/up.md': 'created',
      'packages/web/package.json': 'updated',
    });
    expect(await readFile(join(root, 'packages/core/up.md'), 'utf8')).toBe(
      '../../x\n',
    );
    expect((await syncWithLayers(root, true, [layer])).ok).toBe(true);
  });

  it.each([
    ['git-cliff -o CHANGELOG.md', false],
    ['tsx src/cli/repo-tools/index.ts changelog', true],
  ])('with the changelog script %j, --check passes: %s', async (own, ok) => {
    const { sync } = await setup({
      'package.json': { name: 'lib', scripts: { changelog: own } },
    });
    await sync(false);
    const report = await sync(true);
    expect(report.ok).toBe(ok);
    expect(report.problems).toEqual(
      ok
        ? []
        : [
            'package.json has a changelog script of its own; delete it, and sync writes the one releases need',
          ],
    );
  });

  it.each([true, false])(
    'reports a release config that isn’t the shared one, which fails only --check (check: %s)',
    async (check) => {
      const { sync } = await setup({
        '.release-it.ts': 'export default {};\n',
      });
      if (check) await sync(false);
      const report = await sync(check);
      expect(report.problems).toEqual([
        '.release-it.ts must export the shared createReleaseItConfig()',
      ]);
      expect(report.ok).toBe(!check);
    },
  );
});
