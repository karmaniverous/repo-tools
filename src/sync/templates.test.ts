import { describe, expect, it } from 'vitest';

import { discoverTemplates } from './discover.ts';
import { repoToolsLayer } from './extension.ts';
import { loadCatalog } from './loadCatalog.ts';

describe('the shipped templates', () => {
  it('break no layering rule and hold only documented tokens', async () => {
    const catalog = await loadCatalog([repoToolsLayer()]);
    expect(catalog.map((d) => [d.dest, d.ownership])).toEqual([
      ['.editorconfig', 'whole'],
      ['.gitattributes', 'whole'],
      ['.github/copilot-instructions.md', 'whole'],
      ['.gitignore', 'managed-block'],
      ['.nvmrc', 'whole'],
      ['.prettierignore', 'managed-block'],
      ['.release-it.ts', 'seeded'],
      ['.vscode/extensions.json', 'merged-json'],
      ['.vscode/settings.json', 'merged-json'],
      ['AGENTS.md', 'managed-block'],
      ['CLAUDE.md', 'whole'],
      ['eslint.config.ts', 'seeded'],
      ['knip.config.ts', 'seeded'],
      ['lefthook.yml', 'seeded'],
      ['package.json', 'managed-keys'],
      ['rollup.config.ts', 'seeded'],
      ['tsconfig.json', 'seeded'],
      ['tsdoc.json', 'whole'],
      ['typedoc.json', 'seeded'],
      ['vitest.config.ts', 'seeded'],
    ]);
  });

  it('pin .nvmrc to one version for every repo', async () => {
    const templates = await discoverTemplates([repoToolsLayer()]);
    const nvmrc = templates.filter((t) => t.dest === '.nvmrc');
    expect(nvmrc.map((t) => [t.folder, t.content])).toEqual([['base', '24\n']]);
  });

  it('hold scripts that run the same in every shell: no $ and no single quote', async () => {
    const templates = await discoverTemplates([repoToolsLayer()]);
    const scripts = templates
      .filter((t) => t.dest === 'package.json')
      .flatMap((t) => {
        const { scripts = {}, scriptDefaults = {} } = JSON.parse(t.content) as {
          scripts?: Record<string, string>;
          scriptDefaults?: Record<string, string>;
        };
        return Object.entries({ ...scripts, ...scriptDefaults }).map(
          ([name, command]) => [`${t.folder}:${name}`, command],
        );
      });
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter(([, command]) => /[$']/.test(command))).toEqual([]);
  });
});
