/** What `repo-tools`' own templates give a private repo that is one app. */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { syncRepo } from './syncRepo.ts';

const repo = useTempRepos();

const app = {
  name: 'app',
  private: true,
  devDependencies: { vite: '^7.0.0' },
};
const releaseFiles = ['.env.local.template', '.release-it.ts'];

const synced = async (manifest: object) => {
  const root = await repo({ 'package.json': manifest });
  const { problems } = await syncRepo({ root });
  const { scripts } = JSON.parse(
    await readFile(join(root, 'package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };
  const tsconfig = await readFile(join(root, 'tsconfig.json'), 'utf8');
  const files = releaseFiles.filter((name) => existsSync(join(root, name)));
  return { root, problems, scripts, tsconfig, files };
};

describe('a private app', () => {
  it('gets all it needs to release once it has a release script', async () => {
    const { root, problems, scripts, files } = await synced({
      ...app,
      scripts: { release: 'release-it' },
    });
    expect(problems).toEqual([]);
    expect(files).toEqual(releaseFiles);
    expect(scripts).toMatchObject({
      release: 'dotenvx run -f .env.local -- release-it',
      changelog: 'repo-tools changelog',
    });
    expect(scripts['release:pre']).toContain('--preRelease');
    // Rollup and the docs are for packages that are published.
    expect(scripts).not.toHaveProperty('build');
    expect(scripts).not.toHaveProperty('docs');
    expect((await syncRepo({ root, check: true })).ok).toBe(true);
  });

  it('gets nothing to release with when it has none', async () => {
    const { problems, scripts, files } = await synced(app);
    expect(problems).toEqual([]);
    expect(files).toEqual([]);
    expect(Object.keys(scripts).join()).not.toMatch(/release|changelog/);
  });

  it('gets a tsconfig.json with JSX and the DOM, which no other private repo does', async () => {
    const base = '@karmaniverous/repo-tools/tsconfig/base.json';
    const own = JSON.parse((await synced(app)).tsconfig) as object;
    const other = JSON.parse(
      (await synced({ name: 'tool', private: true })).tsconfig,
    ) as object;
    expect(own).toEqual({
      ...other,
      extends: [base, '@karmaniverous/repo-tools/tsconfig/app.json'],
    });
    expect(other).toHaveProperty('extends', [base]);
  });
});
