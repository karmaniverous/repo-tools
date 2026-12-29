import { join } from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { createEslintConfig } from './eslint.ts';

const tempRepo = useTempRepos();

/** The rules that report a file of a repo, with the Markdown checks on. */
const findings = async (files: Record<string, string>, file: string) => {
  const cwd = await tempRepo(files);
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: createEslintConfig({
      markdownLinks: true,
      skills: { maxDescription: 20, maxLength: 100 },
      tsconfigRootDir: cwd,
    }),
  });
  const [result] = await eslint.lintFiles([join(cwd, file)]);
  return result.messages.map((m) => m.ruleId ?? m.message);
};

describe('the Markdown checks', () => {
  it.each([
    ['[a](gone.md)', ['markdown-links/no-missing-path']],
    ['[a](b.md#gone)', ['markdown-links/no-missing-path']],
    ['[a](#gone)', ['markdown/no-missing-link-fragments']],
    ['[a](b.md#here) [b](#top) [c](https://example.com/gone)', []],
    ['[a]({name}.md) [b]($DIR/a.md#b) [c](#{part})', []],
  ])('reads the links in %s', async (links, expected) => {
    const files = { 'a.md': `# Top\n\n${links}\n`, 'b.md': '## Here\n' };
    expect(await findings(files, 'a.md')).toEqual(expected);
  });

  it.each([
    ['is right', 'name: mail\ndescription: Sends mail.', 0],
    ['has another name', 'name: post\ndescription: Sends mail.', 1],
    ['has no description', 'name: mail', 1],
    ['is not YAML', 'name: mail\ndescription: Use for: mail', 1],
    ['describes too much', `name: mail\ndescription: ${'a'.repeat(21)}`, 1],
    ['is too long', `name: mail\ndescription: b\n# ${'a'.repeat(99)}`, 1],
  ])('reads a skill that %s', async (_, frontMatter, count) => {
    const files = { 'mail/SKILL.md': `---\n${frontMatter}\n---\n` };
    expect(await findings(files, 'mail/SKILL.md')).toEqual(
      Array.from({ length: count }, () => 'repo-tools/skill-file'),
    );
  });
});
