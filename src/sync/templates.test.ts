import { describe, expect, it } from 'vitest';

import { discoverTemplates } from './discover';
import { repoToolsLayer } from './extension';
import { loadCatalog } from './loadCatalog';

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
      ['.vscode/extensions.json', 'merged-json'],
      ['.vscode/settings.json', 'merged-json'],
      ['AGENTS.md', 'managed-block'],
      ['CLAUDE.md', 'whole'],
    ]);
  });

  it('pin .nvmrc to one version for every repo', async () => {
    const templates = await discoverTemplates([repoToolsLayer()]);
    const nvmrc = templates.filter((t) => t.dest === '.nvmrc');
    expect(nvmrc.map((t) => [t.folder, t.content])).toEqual([['base', '24\n']]);
  });
});
