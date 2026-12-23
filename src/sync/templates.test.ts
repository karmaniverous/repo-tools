import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { discoverTemplates } from './discover.ts';
import { repoToolsLayer } from './extension.ts';
import { parseJson } from './json.ts';
import { loadCatalog } from './loadCatalog.ts';
import { findPackageRoot } from './packageRoot.ts';

describe('the shipped templates', () => {
  it('break no layering rule and hold only documented tokens', async () => {
    const catalog = await loadCatalog([repoToolsLayer()]);
    expect(catalog.map((d) => [d.dest, d.ownership])).toEqual([
      ['.editorconfig', 'whole'],
      ['.env.local.template', 'whole'],
      ['.gitattributes', 'managed-block'],
      ['.github/copilot-instructions.md', 'whole'],
      ['.github/workflows/ci.yml', 'seeded'],
      ['.gitignore', 'managed-block'],
      ['.nvmrc', 'whole'],
      ['.prettierignore', 'managed-block'],
      ['.release-it.ts', 'seeded'],
      ['.vscode/extensions.json', 'merged-json'],
      ['.vscode/settings.json', 'merged-json'],
      ['<package>/.release-it.ts', 'seeded'],
      ['<package>/package.json', 'managed-keys'],
      ['<package>/rollup.config.ts', 'seeded'],
      ['<package>/tsconfig.json', 'seeded'],
      ['<package>/tsdoc.json', 'whole'],
      ['<package>/typedoc.json', 'seeded'],
      ['<package>/vitest.config.ts', 'seeded'],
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

  it('ignore a folder a source tree may have only at the root', async () => {
    const templates = await discoverTemplates([repoToolsLayer()]);
    const lines = templates
      .filter((t) => t.dest === '.gitignore')
      .flatMap((t) => t.content.split('\n'));
    for (const folder of ['context', 'esm', 'local']) {
      expect(lines).toContain(`/${folder}/`);
      expect(lines).not.toContain(`${folder}/`);
    }
    // Every package of a repo with workspaces has these.
    for (const folder of ['coverage', 'dist', 'node_modules'])
      expect(lines).toContain(`${folder}/`);
  });

  it('define the tags TypeDoc adds, so a repo needs no TypeDoc to lint', async () => {
    const templates = await discoverTemplates([repoToolsLayer()]);
    const tsdoc = templates.find((t) => t.dest === 'tsdoc.json');
    const typedoc = join(findPackageRoot(), 'node_modules/typedoc/tsdoc.json');
    expect(parseJson(tsdoc?.content ?? '', 'tsdoc.json', true)).toEqual(
      parseJson(await readFile(typedoc, 'utf8'), typedoc, true),
    );
  });

  it('hold scripts that run the same in every shell: no $ and no single quote', async () => {
    const templates = await discoverTemplates([repoToolsLayer()]);
    const scripts = templates
      .filter((t) => t.dest.endsWith('package.json'))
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

  it('have a repo’s root lint what its packages don’t, so no file is linted twice', async () => {
    const templates = await discoverTemplates([repoToolsLayer()]);
    const source = templates.find(
      (t) => t.folder === 'workspaces' && t.dest === 'package.json',
    );
    expect(JSON.parse(source?.content ?? '{}')).toMatchObject({
      scripts: {
        'lint:root': 'eslint {{ignorePackages}} .',
        'lint:fix:root': 'eslint --fix {{ignorePackages}} .',
      },
    });
  });

  it.each([
    ['root-library', 'package.json', '.env.local'],
    ['package-library', '<package>/package.json', '{{packageRoot}}/.env.local'],
  ])(
    'release a %s from the root’s .env.local, release:pre ending in a flag that takes no value',
    async (folder, dest, env) => {
      const templates = await discoverTemplates([repoToolsLayer()]);
      const source = templates.find(
        (t) => t.folder === folder && t.dest === dest,
      );
      const { scripts } = JSON.parse(source?.content ?? '{}') as {
        scripts: Record<string, string>;
      };
      expect(scripts.release).toBe(`dotenvx run -f ${env} -- release-it`);
      // A version after a bare --preRelease would be read as the prerelease's name.
      expect(scripts['release:pre']).toMatch(/ --no-git\.requireBranch$/);
      expect(scripts['release:pre'].startsWith(`${scripts.release} `)).toBe(
        true,
      );
    },
  );

  it('give a repo that publishes an API the caller that also builds docs', async () => {
    const callers = (await discoverTemplates([repoToolsLayer()])).filter(
      (t) => t.dest === '.github/workflows/ci.yml',
    );
    const text = Object.fromEntries(callers.map((t) => [t.folder, t.content]));
    expect(text.api.startsWith(text.base)).toBe(true);
    expect(text.api.slice(text.base.length)).toMatch(
      /^ {6}docs-commands: '\["npm run build", "npm run docs"\]'\n$/,
    );
  });
});
