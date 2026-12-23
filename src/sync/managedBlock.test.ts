import { describe, expect, it } from 'vitest';

import {
  composeBlock,
  readBlock,
  withoutCopies,
  writeBlock,
} from './managedBlock.ts';

const start = '# --- repo-tools: managed block start (do not edit) ---';
const end = '# --- repo-tools: managed block end ---';
const mdStart = '<!-- repo-tools: managed block start (do not edit) -->';
const mdEnd = '<!-- repo-tools: managed block end -->';

describe('composeBlock', () => {
  it('joins the parts in order, dropping leading and trailing newlines', () => {
    expect(composeBlock(['\na\nb\n\n', '\nc\n'])).toBe('a\nb\nc');
  });

  it('settles: what it composes reads back unchanged', () => {
    const body = composeBlock(['\n\nx\n']);
    expect(readBlock('.gitignore', writeBlock('.gitignore', '', body))).toBe(
      body,
    );
  });
});

describe('withoutCopies', () => {
  it.each([
    ['the whole file', 'a\nb\n', ['\na\nb\n'], ''],
    ['a part among other lines', 'x\na\nb\ny\n', ['a\nb\n'], 'x\ny\n'],
    ['each part, wherever it is', 'c\nx\na\n', ['a\n', 'c\n'], 'x\n'],
    ['every copy', 'a\nx\na\n', ['a'], 'x\n'],
    ['nothing when only some lines match', 'a\nx\nb\n', ['a\nb'], 'a\nx\nb\n'],
    ['nothing for an empty part', 'a\n\nb\n', ['\n'], 'a\n\nb\n'],
  ])('drops %s', (_name, content, parts, left) => {
    expect(withoutCopies(content, parts).trimStart()).toBe(left);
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

  it('puts a new Markdown block at the end, with blank lines, as Prettier formats it', () => {
    expect(writeBlock('AGENTS.md', '# Mine\n\nRules.\n\n', '## Gates')).toBe(
      `# Mine\n\nRules.\n\n${mdStart}\n\n## Gates\n\n${mdEnd}\n`,
    );
  });

  it('leaves a Markdown block where it put it on the next write', () => {
    const first = writeBlock('AGENTS.md', '# Title', 'x');
    expect(writeBlock('AGENTS.md', first, 'x')).toBe(first);
    expect(readBlock('AGENTS.md', first)).toBe('x');
  });
});

describe('readBlock', () => {
  it.each([
    ['a block', `x\n${start}\na\nb\n${end}\ny\n`, 'a\nb'],
    ['an empty block', `${start}\n${end}\n`, ''],
    ['no block', 'a\nb\n', undefined],
    ['markers with trailing whitespace', `${start} \na\n${end}\t\n`, 'a'],
    ['indented markers', `  ${start}\na\n\t${end}\n`, 'a'],
  ])('reads %s', (_name, content, body) => {
    expect(readBlock('.gitignore', content)).toBe(body);
  });

  it.each([
    ['a start marker with no end', `${start}\na\n`],
    ['an end marker with no start', `a\n${end}\n`],
    ['an end marker before the start', `${end}\n${start}\na\n`],
    ['two blocks', `${start}\na\n${end}\n${start}\nb\n${end}\n`],
  ])(
    'fails on %s, naming the file, when reading or writing',
    (_name, content) => {
      const message =
        ".gitignore: the managed block's markers are broken (expected one start marker, then one end marker); fix them by hand, then sync again";
      expect(() => readBlock('.gitignore', content)).toThrow(message);
      expect(() => writeBlock('.gitignore', content, 'x')).toThrow(message);
    },
  );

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
