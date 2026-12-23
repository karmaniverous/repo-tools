/**
 * Managed blocks: the part of a file between two marker comments belongs to
 * `repo-tools`; the repo's lines before and after it are its own. Markdown
 * files use HTML comments, every other file `#` comments. Pure.
 *
 * @module
 */

interface Markers {
  start: string;
  end: string;
  /** Text between a marker and the body: a blank line in Markdown, as Prettier formats it. */
  pad: string;
}

const markersFor = (dest: string): Markers =>
  dest.endsWith('.md')
    ? {
        start: '<!-- repo-tools: managed block start (do not edit) -->',
        end: '<!-- repo-tools: managed block end -->',
        pad: '\n',
      }
    : {
        start: '# --- repo-tools: managed block start (do not edit) ---',
        end: '# --- repo-tools: managed block end ---',
        pad: '',
      };

const trimEndNewlines = (text: string): string => text.replace(/\n+$/, '');

const trimNewlines = (text: string): string =>
  trimEndNewlines(text.replace(/^\n+/, ''));

/**
 * Join a block's parts, one per contributing folder, in order.
 *
 * @param parts - Each folder's template text.
 * @returns The block's body.
 */
export const composeBlock = (parts: readonly string[]): string =>
  parts.map(trimNewlines).join('\n');

/** The lines of `lines` without every run of them that repeats `copy`. */
const withoutRun = (
  lines: readonly string[],
  copy: readonly string[],
): string[] => {
  const at = lines.findIndex((_, i) =>
    copy.every((line, j) => lines[i + j] === line),
  );
  return at === -1
    ? [...lines]
    : [
        ...lines.slice(0, at),
        ...withoutRun(lines.slice(at + copy.length), copy),
      ];
};

/**
 * Drop from a file with no block yet what its block will hold: a file that
 * was once synced whole has every line of it, and would otherwise keep them
 * all a second time, outside the block.
 *
 * @param content - The file's text.
 * @param parts - Each folder's template text.
 * @returns The text without its copies of each part; a part counts only when all its lines are there, together.
 */
export const withoutCopies = (
  content: string,
  parts: readonly string[],
): string =>
  parts
    .map(trimNewlines)
    .filter((part) => part !== '')
    .reduce(
      (lines, part) => withoutRun(lines, part.split('\n')),
      content.split('\n'),
    )
    .join('\n');

interface Located {
  before: string;
  body: string;
  after: string;
}

const indicesOf = (lines: readonly string[], marker: string): number[] =>
  lines.flatMap((line, i) => (line.trim() === marker ? [i] : []));

const locate = (
  dest: string,
  content: string,
  { start, end }: Markers,
): Located | undefined => {
  const lines = content.split('\n');
  const starts = indicesOf(lines, start);
  const ends = indicesOf(lines, end);
  if (starts.length === 0 && ends.length === 0) return undefined;
  const [s] = starts;
  const [e] = ends;
  if (starts.length !== 1 || ends.length !== 1 || e < s)
    throw new Error(
      `${dest}: the managed block's markers are broken (expected one start marker, then one end marker); fix them by hand, then sync again`,
    );
  return {
    before: lines
      .slice(0, s)
      .map((line) => `${line}\n`)
      .join(''),
    body: trimNewlines(lines.slice(s + 1, e).join('\n')),
    after: lines.slice(e + 1).join('\n'),
  };
};

/**
 * The body of the managed block in a file.
 *
 * @param dest - The file's destination, which picks the marker style.
 * @param content - The file's text.
 * @returns The block's body, or `undefined` when the file has no block.
 * @throws Error naming the file when its markers are broken: one without the other, more than one, or the end before the start.
 */
export const readBlock = (dest: string, content: string): string | undefined =>
  locate(dest, content, markersFor(dest))?.body;

/**
 * Write a managed block into a file, keeping the repo's own lines. A file
 * with no block gets one at the top, its own lines kept below it; Markdown
 * gets it at the end, below the repo's own title and text.
 *
 * @param dest - The file's destination, which picks the marker style.
 * @param content - The file's text; empty for a new file.
 * @param body - The block's body.
 * @returns The file's new text.
 * @throws Error naming the file when its markers are broken.
 */
export const writeBlock = (
  dest: string,
  content: string,
  body: string,
): string => {
  const markers = markersFor(dest);
  const { start, end, pad } = markers;
  const block = `${start}\n${pad}${body}\n${pad}${end}\n`;
  const located = locate(dest, content, markers);
  if (located !== undefined) return `${located.before}${block}${located.after}`;
  const rest = trimNewlines(content);
  if (rest.length === 0) return block;
  return markers.pad === '' ? `${block}\n${rest}\n` : `${rest}\n\n${block}`;
};
