import { describe, expect, it } from 'vitest';

import { composeBlock, readBlock, writeBlock } from './managedBlock';

const start = '# --- repo-tools: managed block start (do not edit) ---';
const end = '# --- repo-tools: managed block end ---';
const mdStart = '<!-- repo-tools: managed block start (do not edit) -->';
const mdEnd = '<!-- repo-tools: managed block end -->';

describe('composeBlock', () => {
  it('joins the parts in order, dropping trailing newlines', () => {
    expect(composeBlock(['a\nb\n\n', 'c\n'])).toBe('a\nb\nc');
  });
});

describe('writeBlock', () => {
  it('writes a new file as the block alone', () => {
    expect(writeBlock('.gitignore', '', 'dist/')).toBe(
      `${start}\ndist/\n${end}\n`,
    );
  });

  it('puts a block on top of a file that has none, keeping its lines below', () => {
    expect(writeBlock('.gitignore', '\n\nmine/\n', 'dist/')).toBe(
      `${start}\ndist/\n${end}\n\nmine/\n`,
    );
  });

  it('replaces the block in place, keeping the lines before and after it', () => {
    const file = `top/\n${start}\nold/\n${end}\nbottom/\n`;
    expect(writeBlock('.gitignore', file, 'new/')).toBe(
      `top/\n${start}\nnew/\n${end}\nbottom/\n`,
    );
  });

  it('keeps a block that ends the file without a newline whole', () => {
    expect(writeBlock('.gitignore', `${start}\nold/\n${end}`, 'new/')).toBe(
      `${start}\nnew/\n${end}\n`,
    );
  });

  it('uses HTML comments with blank lines in Markdown, as Prettier formats it', () => {
    expect(writeBlock('AGENTS.md', '# Mine\n', '## Gates')).toBe(
      `${mdStart}\n\n## Gates\n\n${mdEnd}\n\n# Mine\n`,
    );
  });
});

describe('readBlock', () => {
  it.each([
    ['a block', `x\n${start}\na\nb\n${end}\ny\n`, 'a\nb'],
    ['an empty block', `${start}\n${end}\n`, ''],
    ['no block', 'a\nb\n', undefined],
    ['a start marker with no end', `${start}\na\n`, undefined],
    ['an end marker before the start', `${end}\n${start}\na\n`, undefined],
  ])('reads %s', (_name, content, body) => {
    expect(readBlock('.gitignore', content)).toBe(body);
  });

  it('reads a Markdown block without its blank lines', () => {
    expect(readBlock('AGENTS.md', `${mdStart}\n\n## Gates\n\n${mdEnd}\n`)).toBe(
      '## Gates',
    );
  });

  it('does not read a # block in Markdown', () => {
    expect(readBlock('AGENTS.md', `${start}\na\n${end}\n`)).toBeUndefined();
  });

  it('round-trips what writeBlock writes', () => {
    const written = writeBlock('.prettierignore', 'mine\n', 'x\ny\n');
    expect(readBlock('.prettierignore', written)).toBe('x\ny');
  });
});
