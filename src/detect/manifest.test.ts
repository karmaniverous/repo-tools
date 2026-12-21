import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { readManifest, workspacePatterns } from './manifest.ts';

const repo = useTempRepos();

describe('readManifest', () => {
  it('reads the fields detection needs and keeps the rest', async () => {
    const root = await repo({
      'package.json': { name: 'x', private: true, version: '1.0.0' },
    });
    expect(await readManifest(root)).toEqual({
      name: 'x',
      private: true,
      version: '1.0.0',
    });
  });

  it('fails naming the file when there is no package.json', async () => {
    const root = await repo({});
    await expect(readManifest(root)).rejects.toThrow(
      /Cannot read .*package\.json/,
    );
  });

  it('fails naming the file when it is not JSON', async () => {
    const root = await repo({ 'package.json': '{ nope' });
    await expect(readManifest(root)).rejects.toThrow(
      /package\.json is not valid JSON/,
    );
  });

  it('fails naming the file and the field when a field has the wrong type', async () => {
    const root = await repo({ 'package.json': { private: 'yes' } });
    await expect(readManifest(root)).rejects.toThrow(
      /package\.json is invalid:[\s\S]*private/,
    );
  });
});

describe('workspacePatterns', () => {
  it('is undefined with no workspaces key', () => {
    expect(workspacePatterns({})).toBeUndefined();
  });

  it('reads the array form', () => {
    expect(workspacePatterns({ workspaces: ['packages/*'] })).toEqual([
      'packages/*',
    ]);
  });

  it('reads the object form', () => {
    expect(
      workspacePatterns({ workspaces: { packages: ['packages/*'] } }),
    ).toEqual(['packages/*']);
  });
});
