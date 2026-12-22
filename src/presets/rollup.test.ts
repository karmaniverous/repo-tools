import type { OutputOptions, Plugin, RollupOptions } from 'rollup';
import { rollup } from 'rollup';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { createRollupConfig } from './rollup.ts';

const tempRepo = useTempRepos();

afterEach(() => {
  vi.restoreAllMocks();
});

/** Configs built in a package whose manifest is `manifest`. */
const configsFor = async (
  manifest: object,
  options: Parameters<typeof createRollupConfig>[0],
): Promise<RollupOptions[]> => {
  const root = await tempRepo({
    'package.json': manifest,
    'tsconfig.json': {},
  });
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  return createRollupConfig(options);
};

const outputOf = (config: RollupOptions | undefined): OutputOptions => {
  const { output } = config ?? {};
  if (output === undefined || Array.isArray(output))
    throw new Error('expected one output');
  return output;
};

const isExternal = (config: RollupOptions | undefined, id: string) => {
  const { external } = config ?? {};
  if (typeof external !== 'function') throw new Error('expected a function');
  return external(id, undefined, false);
};

const pluginNames = ({ plugins }: RollupOptions): string[] =>
  (plugins as Plugin[]).map(({ name }) => name);

const compilerOptions = {
  module: 'ESNext',
  moduleResolution: 'Bundler',
  noEmit: true,
  strict: true,
  target: 'ES2023',
  types: [],
};

/** A package on disk, built with its config; the build's warning codes and chunks. */
const build = async (
  files: Record<string, string | object>,
  options: Parameters<typeof createRollupConfig>[0],
) => {
  const root = await tempRepo({ 'package.json': {}, ...files });
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  const warnings: (string | undefined)[] = [];
  const outputs = [];
  for (const config of createRollupConfig(options)) {
    const bundle = await rollup({
      ...config,
      onwarn: (warning) => {
        config.onwarn?.(warning, (w) => {
          warnings.push(typeof w === 'object' ? w.code : undefined);
        });
      },
    });
    outputs.push((await bundle.generate(outputOf(config))).output);
    await bundle.close();
  }
  return { warnings, outputs };
};

// Some tests compile a package; a slow runner takes seconds to load TypeScript.
describe('createRollupConfig', { timeout: 60_000 }, () => {
  it('builds the entries, their types, then each CLI with a shebang', async () => {
    const [lib, types, cli, ...rest] = await configsFor(
      {},
      {
        entries: { index: 'src/index.ts', eslint: 'src/eslint.ts' },
        bin: { tool: 'src/cli/tool/index.ts' },
      },
    );
    expect(rest).toEqual([]);
    expect(lib.input).toEqual({
      index: 'src/index.ts',
      eslint: 'src/eslint.ts',
    });
    expect(outputOf(lib)).toMatchObject({ dir: 'dist', format: 'esm' });
    expect(outputOf(types)).toMatchObject({ entryFileNames: '[name].d.ts' });
    expect(cli.input).toBe('src/cli/tool/index.ts');
    expect(outputOf(cli)).toMatchObject({
      dir: 'dist/cli/tool',
      entryFileNames: 'index.js',
      banner: '#!/usr/bin/env node',
    });
  });

  it('builds only the CLIs of a package with no entries', async () => {
    const configs = await configsFor({}, { bin: { tool: 'src/cli.ts' } });
    expect(configs.map((c) => outputOf(c).dir)).toEqual(['dist/cli/tool']);
  });

  it('puts fresh copies of the package’s own plugins first in every JavaScript build', async () => {
    const plugins = vi.fn((): Plugin[] => [{ name: 'own' }]);
    const [lib, types, cli] = await configsFor(
      {},
      { entries: { index: 'a.ts' }, bin: { tool: 'b.ts' }, plugins },
    );
    expect([lib, types, cli].map((c) => pluginNames(c)[0])).toEqual([
      'own',
      'dts',
      'own',
    ]);
    expect(plugins).toHaveBeenCalledTimes(2);
  });

  it('writes everything to the given directory', async () => {
    const configs = await configsFor(
      {},
      {
        entries: { index: 'src/index.ts' },
        bin: { tool: 'src/cli/tool/index.ts' },
        outDir: 'lib',
      },
    );
    expect(configs.map((c) => outputOf(c).dir)).toEqual([
      'lib',
      'lib',
      'lib/cli/tool',
    ]);
  });

  it('keeps dependencies, peers, optional dependencies and built-ins external', async () => {
    const [lib] = await configsFor(
      {
        dependencies: { zod: '1' },
        peerDependencies: { eslint: '1' },
        optionalDependencies: { fsevents: '1' },
      },
      { entries: { index: 'src/index.ts' } },
    );
    const external = ['zod', 'zod/mini', 'eslint', 'fsevents', 'tslib'];
    const builtIns = ['node:fs', 'fs'];
    const bundled = ['zodiac', './local', 'radash'];
    expect(
      [...external, ...builtIns, ...bundled].filter((id) =>
        isExternal(lib, id),
      ),
    ).toEqual([...external, ...builtIns]);
  });

  it('compiles with the given tsconfig, without the tests it includes', async () => {
    const { outputs, warnings } = await build(
      {
        'tsconfig.build.json': {
          compilerOptions: {
            ...compilerOptions,
            paths: { sibling: ['./sibling/index.ts'] },
          },
        },
        'src/index.ts':
          "import type { Thing } from 'sibling';\nexport const thing: Thing = { size: 1 };\n",
        'src/index.test.ts': "export const wrong: number = 'x';\n",
        'sibling/index.ts': 'export interface Thing { size: number }\n',
      },
      { entries: { index: 'src/index.ts' }, tsconfig: './tsconfig.build.json' },
    );
    expect(outputs.map((files) => files.map((f) => f.fileName))).toEqual([
      ['index.js'],
      ['index.d.ts'],
    ]);
    expect(warnings).toEqual([]);
    const [, [types]] = outputs;
    expect(types).toMatchObject({
      code: expect.stringContaining('interface Thing') as string,
    });
  });

  it.each([
    [
      'reports',
      'in the package',
      'src',
      'ts',
      './a',
      ['UNRESOLVED_IMPORT', 'CIRCULAR_DEPENDENCY'],
    ],
    [
      'ignores',
      'in a dependency',
      'node_modules/dep',
      'js',
      'dep',
      ['UNRESOLVED_IMPORT'],
    ],
  ])('%s circular imports %s', async (_, _where, dir, ext, entry, expected) => {
    const { warnings } = await build(
      {
        'tsconfig.json': { compilerOptions },
        'node_modules/dep/package.json': { name: 'dep', main: 'a.js' },
        [`${dir}/a.${ext}`]:
          "import { b } from './b';\nexport const a = 1;\nconsole.log(b);\n",
        [`${dir}/b.${ext}`]:
          "import { a } from './a';\nexport const b = 2;\nconsole.log(a);\n",
        'src/index.ts': `import '${entry}';\nimport 'nowhere';\n`,
      },
      { bin: { tool: 'src/index.ts' } },
    );
    // 'nowhere' shows that Rollup's and TypeScript's own findings get through.
    expect(warnings.filter((code) => code !== 'PLUGIN_WARNING')).toEqual(
      expected,
    );
    expect(warnings).toContain('PLUGIN_WARNING');
  });

  it.each([
    [{}, /at least one entry or bin/],
    [{ entries: {}, bin: {} }, /at least one entry or bin/],
    [
      { entries: { index: 'a.ts' }, plugins: [] },
      /a function that returns plugins/,
    ],
    [{ entries: { index: '' } }, /entries/],
    [{ entries: { index: 'a.ts' }, other: 1 }, /other/],
  ])('refuses %j', async (options, message) => {
    await expect(
      configsFor({}, options as Parameters<typeof createRollupConfig>[0]),
    ).rejects.toThrow(message);
  });
});
