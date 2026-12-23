import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { defineExtension } from './extension.ts';
import { checkExtensions } from './loadCatalog.ts';
import { syncRepo } from './syncRepo.ts';

const repo = useTempRepos();

/** A fixture extender, declared as a real extender would declare itself. */
const extender = defineExtension({
  name: 'fixture-extender',
  templates: join(import.meta.dirname, '__fixtures__', 'extender', 'templates'),
  replaces: ['.github/copilot-instructions.md'],
  replacesScripts: ['release', 'changelog'],
  seeds: ['extender.config.json'],
  tokens: { extenderMajor: '3' },
});

describe('a fixture extender', () => {
  it('passes checkExtensions, which lists what the layers write', async () => {
    const dests = await checkExtensions([extender]);
    expect(dests).toContain('EXTENDER.md');
    expect(dests).toContain('.github/copilot-instructions.md');
  });

  it('fails checkExtensions when it ships a whole file it does not list in replaces', async () => {
    await expect(
      checkExtensions([{ ...extender, replaces: [] }]),
    ).rejects.toThrow(
      'fixture-extender: templates/base/.github/copilot-instructions.md ships .github/copilot-instructions.md',
    );
  });

  it('layers its templates after repo-tools’ own, replacing what it lists', async () => {
    const root = await repo({ 'package.json': { name: 'lib' } });
    const read = (path: string) => readFile(join(root, path), 'utf8');
    const written = await syncRepo({ root, extensions: [extender] });
    expect(written.ok).toBe(true);
    expect(await read('.github/copilot-instructions.md')).toContain(
      'Replaced by the fixture extender.',
    );
    expect(await read('EXTENDER.md')).toContain(
      'extender major 3; GitHub keeps ${{ github.ref }}.',
    );
    expect(await read('.gitignore')).toMatch(
      /\/context\/\n\.extender\/\n# --- repo-tools: managed block end ---\n$/,
    );
    expect(await read('CLAUDE.md')).toContain('AGENTS.md');
    expect(written.results.map((r) => r.dest)).not.toContain('SERVICE.md');

    const checked = await syncRepo({
      root,
      check: true,
      extensions: [extender],
    });
    expect(checked.ok).toBe(true);
  });

  it('replaces the managed blocks it lists, the repo’s own lines kept', async () => {
    const root = await repo({
      'package.json': { name: 'lib' },
      'AGENTS.md': '# Mine\n',
    });
    const read = (path: string) => readFile(join(root, path), 'utf8');
    await syncRepo({ root });
    expect(await read('AGENTS.md')).toContain('`repo-tools` itself');
    const layer = await repo({
      'templates/base/AGENTS.md': '## Acme gates\n',
      'templates/base/gitignore': '/local/\n',
    });
    const extensions = [
      {
        name: 'acme',
        templates: join(layer, 'templates'),
        replaces: ['AGENTS.md', '.gitignore'],
      },
    ];
    await syncRepo({ root, extensions });
    expect(await read('AGENTS.md')).toBe(
      '# Mine\n\n<!-- repo-tools: managed block start (do not edit) -->\n\n## Acme gates\n\n<!-- repo-tools: managed block end -->\n',
    );
    expect(await read('.gitignore')).toMatch(/ ---\n\/local\/\n# --- /);
  });

  it('fails --check on repo-tools’ own copy of a file it replaces', async () => {
    const root = await repo({ 'package.json': { name: 'lib' } });
    await syncRepo({ root });
    const checked = await syncRepo({
      root,
      check: true,
      extensions: [extender],
    });
    expect(
      checked.results.find((r) => r.dest === '.github/copilot-instructions.md')
        ?.status,
    ).toBe('differs');
  });

  it('replaces and drops the scripts it lists', async () => {
    const root = await repo({
      'package.json': { name: 'lib', scripts: { changelog: 'mine' } },
      '.release-it.ts': 'export default createReleaseItConfig();\n',
    });
    const options = { root, extensions: [extender] };
    await syncRepo(options);
    const { scripts } = JSON.parse(
      await readFile(join(root, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string> };
    expect(scripts).toMatchObject({
      release: 'release-it',
      changelog: 'mine',
      'release:pre': expect.stringMatching(/^dotenvx /) as string,
    });
    expect((await syncRepo({ ...options, check: true })).ok).toBe(true);
  });

  it('seeds its own starter files and its version of repo-tools’, once', async () => {
    const root = await repo({ 'package.json': { name: 'lib' } });
    const options = { root, extensions: [extender] };
    await syncRepo(options);
    const read = (path: string) => readFile(join(root, path), 'utf8');
    expect(await read('extender.config.json')).toBe('{ "extender": true }\n');
    expect(await read('lefthook.yml')).toContain('extender');
    await writeFile(join(root, 'extender.config.json'), '{}\n');
    await writeFile(join(root, 'lefthook.yml'), '# mine\n');
    expect((await syncRepo({ ...options, check: true })).ok).toBe(true);
  });

  it('gives a published package that is only a command no docs build', async () => {
    const root = await repo({
      'package.json': { name: 'cli', bin: './dist/cli.js' },
    });
    const { results } = await syncRepo({ root });
    const dests = results.map((r) => r.dest);
    expect(dests).toContain('rollup.config.ts');
    expect(dests).not.toContain('typedoc.json');
    const read = (path: string) => readFile(join(root, path), 'utf8');
    expect(await read('package.json')).not.toContain('"docs"');
    expect(await read('.github/workflows/ci.yml')).not.toContain(
      'docs-commands',
    );
  });

  it('adds its kind folders where the repo has that kind', async () => {
    const root = await repo({
      'package.json': { private: true, workspaces: ['packages/*'] },
      'packages/service/package.json': { name: 'svc' },
    });
    const report = await syncRepo({ root, extensions: [extender] });
    expect(report.results.map((r) => r.dest)).toContain('SERVICE.md');
  });
});
