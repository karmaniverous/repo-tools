/**
 * Test helper for the pack check: fixture library repos with this repo's
 * TypeScript linked in, and a runner that packs and proves one. Touches the
 * file system and spawns npm.
 *
 * @module
 */
import { mkdir, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { packCheck } from '../pack/packCheck.ts';
import { type RepoFiles, useTempRepos } from './tempRepo.ts';

const modules = resolve(import.meta.dirname, '../../node_modules');

/** This repo's installed `zod`, for fixtures that need a real peer. */
export const zod = join(modules, 'zod');

/** This repo's installed `@types/node`. */
export const nodeTypes = join(modules, '@types', 'node');

/** A sound library fixture; `over` replaces `package.json` fields. */
export const library = (over: object = {}): RepoFiles => ({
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

/**
 * Register temp repos for this test file and return the fixture helpers.
 *
 * @returns `repo` (bare temp repos), `fixture` (a repo with this repo's
 * TypeScript linked in unless `withTypescript` is false) and `problems`
 * (pack-check a repo's root package).
 */
export const usePackFixtures = () => {
  const repo = useTempRepos();
  const fixture = async (files: RepoFiles, withTypescript = true) => {
    const root = await repo(files);
    if (withTypescript) {
      await mkdir(join(root, 'node_modules'), { recursive: true });
      await symlink(
        join(modules, 'typescript'),
        join(root, 'node_modules', 'typescript'),
        'junction',
      );
    }
    return root;
  };
  const problems = async (root: string) => {
    const lines: string[] = [];
    const results = await packCheck({
      root,
      dirs: ['.'],
      log: (l) => lines.push(l),
    });
    return { problems: results.flatMap((r) => r.problems), lines };
  };
  return { repo, fixture, problems };
};
