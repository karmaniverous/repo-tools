import type { OutputOptions, RollupOptions } from 'rollup';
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

describe('createRollupConfig', () => {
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
      banner: '#!/usr/bin/env node',
    });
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

  it.each([
    [{ entries: {} }, /at least one entry/],
    [{ entries: { index: '' } }, /entries/],
    [{ entries: { index: 'a.ts' }, other: 1 }, /other/],
  ])('refuses %j', async (options, message) => {
    await expect(configsFor({}, options)).rejects.toThrow(message);
  });
});
