import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Application } from 'typedoc';
import { afterEach, describe, expect, it, vi } from 'vitest';

import base from '../../typedoc/base.json';
import optionalProperties from '../../typedoc/optional-properties.json';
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

describe('the TypeDoc plugin', () => {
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

describe('the documentation check', () => {
  const { requiredToBeDocumented } = optionalProperties;
  const { validation } = base;
  /** Two values nobody can document, as `z.enum` gives them, and a property someone can. */
  const text = [
    '/** Values by name. */',
    'type Values<T extends string> = { [K in T]: K };',
    '/** The sizes. */',
    "export const sizes = {} as Values<'big' | 'small'>;",
    '/** A box. */',
    'export interface Box { width: number }',
  ].join('\n');
  const files: RepoFiles = {
    'package.json': { name: 'w', version: '1.0.0' },
    ...source,
    'src/index.ts': text,
  };

  /** The names TypeDoc finds undocumented in a repo's docs. */
  const undocumented = async (root: string, options: object) => {
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    const app = await Application.bootstrapWithPlugins({
      plugin: ['typedoc-plugin-replace-text', load],
      validation,
      ...options,
    });
    const names: string[] = [];
    vi.spyOn(app.logger, 'log').mockImplementation((message) => {
      const name = /(\S+) \(Property\).* documentation/.exec(message)?.[1];
      if (name !== undefined) names.push(name);
    });
    const project = await app.convert();
    if (project === undefined) throw new Error('nothing converted');
    app.validate(project);
    return names;
  };

  const single = { entryPoints: ['src/index.ts'], tsconfig: 'tsconfig.json' };

  it('asks for a comment on a property, but not on one no source declares', async () => {
    const names = await undocumented(await repo(files), single);
    expect(names).toEqual(['Box.width']);
  });

  it('asks for none with optional-properties.json', async () => {
    const options = { ...single, requiredToBeDocumented };
    expect(await undocumented(await repo(files), options)).toEqual([]);
  });

  it.each([
    ['its own check', {}, ['Box.width', 'Box.width']],
    ['no check of properties', { requiredToBeDocumented }, []],
  ])(
    'follows each package when TypeDoc merges them: %s',
    async (_name, own, expected) => {
      // Two packages: TypeDoc gives the docs of one to the root to check again.
      const inPackage = (name: string) => ({
        [`packages/${name}/typedoc.json`]: {
          entryPoints: ['src/index.ts'],
          validation,
          ...own,
        },
        ...Object.fromEntries(
          Object.entries({ ...files, 'package.json': { name } }).map(
            ([path, content]) => [`packages/${name}/${path}`, content],
          ),
        ),
      });
      const root = await repo({
        'package.json': { private: true, workspaces: ['packages/*'] },
        ...inPackage('a'),
        ...inPackage('b'),
      });
      expect(
        await undocumented(root, {
          entryPointStrategy: 'packages',
          entryPoints: ['packages/*'],
        }),
      ).toEqual(expected);
    },
  );
});
