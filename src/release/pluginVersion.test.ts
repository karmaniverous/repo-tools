import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { writePluginVersion } from './pluginVersion.ts';

const repo = useTempRepos();

describe('writePluginVersion', () => {
  it('changes the version and nothing else', async () => {
    const dir = await repo({
      'package.json': { version: '1.2.3' },
      'openclaw.plugin.json':
        '{\n  "id": "x",\n  "version": "1.0.0",\n  "tags": ["a", "b"]\n}\n',
    });
    await writePluginVersion(dir);
    expect(await readFile(join(dir, 'openclaw.plugin.json'), 'utf8')).toBe(
      '{\n  "id": "x",\n  "version": "1.2.3",\n  "tags": ["a", "b"]\n}\n',
    );
  });

  it('adds the version when the manifest has none', async () => {
    const dir = await repo({
      'package.json': { version: '1.2.3' },
      'openclaw.plugin.json': '{\n  "id": "x"\n}\n',
    });
    await writePluginVersion(dir);
    expect(await readFile(join(dir, 'openclaw.plugin.json'), 'utf8')).toBe(
      '{\n  "id": "x",\n  "version": "1.2.3"\n}\n',
    );
  });

  it('needs a version to write', async () => {
    const dir = await repo({ 'package.json': {}, 'openclaw.plugin.json': {} });
    await expect(writePluginVersion(dir)).rejects.toThrow(/has no version$/);
  });
});
