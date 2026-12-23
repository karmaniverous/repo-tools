import {
  Application,
  DeclarationReflection,
  FileRegistry,
  normalizePath,
  ProjectReflection,
  ReflectionKind,
  ReflectionSymbolId,
} from 'typedoc';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { name as ownName } from '../../package.json';
import base from '../../typedoc/base.json';
import optionalProperties from '../../typedoc/optional-properties.json';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { load } from './plugin.ts';
import { disownUndeclared } from './undocumentable.ts';

const repo = useTempRepos();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('disownUndeclared', () => {
  const { requiredToBeDocumented } = optionalProperties;
  const { validation } = base;
  /** Two values nobody can document, as `z.enum` gives them, and a property someone can. */
  const text = [
    '/** A choice of values. */',
    'export interface Choice<T> {',
    '  /** The values, by name. */',
    '  values: T;',
    '}',
    '/** Choose between values. */',
    'export const choice = <T extends string>(...names: T[]) =>',
    '  ({ values: {} }) as Choice<{ [K in T]: K }>;',
    '/** The sizes. */',
    "export const sizes = choice('big', 'small');",
    '/** A box. */',
    'export interface Box { width: number }',
  ].join('\n');
  const files: RepoFiles = {
    // This repo's name: TypeDoc takes a property with no source for the
    // package in the folder the process really runs in.
    'package.json': { name: ownName, version: '1.0.0' },
    'tsconfig.json': { compilerOptions: { types: [] }, include: ['src'] },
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

  it('knows such a property when TypeDoc runs in a folder of the package', () => {
    const project = new ProjectReflection('w', new FileRegistry());
    const big = new DeclarationReflection('big', ReflectionKind.Property);
    project.registerReflection(big, undefined, undefined);
    // The path is that of the current folder, and there is no source file.
    const id = {
      packageName: 'w',
      packagePath: normalizePath('sub'),
      qualifiedName: 'big',
    };
    project.registerSymbolId(
      big,
      new ReflectionSymbolId(id, Infinity, NaN, ''),
    );
    disownUndeclared(project);
    expect(project.getSymbolIdFromReflection(big)?.packageName).not.toBe('w');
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
