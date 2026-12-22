import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Application } from 'typedoc';
import { afterEach, describe, expect, it, vi } from 'vitest';

import base from '../../typedoc/base.json';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { load } from './plugin.ts';

const repo = useTempRepos();

afterEach(() => {
  vi.restoreAllMocks();
});

const readme =
  '# Widgets\n\nHello.\n\n<!-- TYPEDOC_EXCLUDE -->\n\nHidden.\n\n<!-- /TYPEDOC_EXCLUDE -->\n';

const source: RepoFiles = {
  'src/index.ts': '/** One. */\nexport const one = 1;\n',
  'tsconfig.json': { compilerOptions: { types: [] }, include: ['src'] },
};

/** Build a repo's docs with the plugin and return the home page. */
const homePage = async (files: RepoFiles, options: object) => {
  const root = await repo({ 'README.md': readme, ...files });
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  const app = await Application.bootstrapWithPlugins({
    plugin: ['typedoc-plugin-replace-text', load],
    readme: join(root, 'README.md'),
    logLevel: 'Error',
    ...{ replaceText: base.replaceText },
    ...options,
  });
  const project = await app.convert();
  if (project === undefined) throw new Error('nothing converted');
  await app.generateDocs(project, join(root, 'docs'));
  return readFile(join(root, 'docs/index.html'), 'utf8');
};

describe('the TypeDoc plugin', { timeout: 60_000 }, () => {
  it('shows a single package’s release under the title', async () => {
    const page = await homePage(
      { 'package.json': { name: 'w', version: '1.2.0' }, ...source },
      { entryPoints: ['src/index.ts'], tsconfig: 'tsconfig.json' },
    );
    expect(page).toMatch(
      /Widgets[^]*Current release:<\/strong> 1\.2\.0[^]*Hello\./,
    );
    expect(page).not.toContain('Hidden');
  });

  it('shows every package’s release when TypeDoc merges packages, and still leaves out what the README marks', async () => {
    const page = await homePage(
      {
        'package.json': { private: true, workspaces: ['packages/*'] },
        'packages/a/package.json': { name: 'a', version: '1.2.0' },
        'packages/b/package.json': { name: 'b' },
        'packages/a/typedoc.json': { entryPoints: ['src/index.ts'] },
        ...Object.fromEntries(
          Object.entries(source).map(([path, text]) => [
            `packages/a/${path}`,
            text,
          ]),
        ),
      },
      { entryPointStrategy: 'packages', entryPoints: ['packages/a'] },
    );
    expect(page).toMatch(/<td>1\.2\.0<\/td>/);
    expect(page).toMatch(/<td>not released yet<\/td>/);
    expect(page).not.toContain('Hidden');
  });

  it('adds nothing when no package is published', async () => {
    const page = await homePage(
      { 'package.json': { name: 'w', private: true }, ...source },
      { entryPoints: ['src/index.ts'], tsconfig: 'tsconfig.json' },
    );
    expect(page).toContain('Hello.');
    expect(page).not.toContain('Current release');
  });
});
