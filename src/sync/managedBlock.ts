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
  parts.map(trimEndNewlines).join('\n');

interface Located {
  before: string;
  body: string;
  after: string;
}

const locate = (
  content: string,
  { start, end }: Markers,
): Located | undefined => {
  const startAt = content.indexOf(`${start}\n`);
  if (startAt === -1) return undefined;
  const bodyAt = startAt + start.length + 1;
  const endAt = content.indexOf(end, bodyAt);
  if (endAt === -1) return undefined;
  const afterAt = endAt + end.length;
  return {
    before: content.slice(0, startAt),
    body: trimNewlines(content.slice(bodyAt, endAt)),
    after: content.slice(content[afterAt] === '\n' ? afterAt + 1 : afterAt),
  };
};

/**
 * The body of the managed block in a file.
 *
 * @param dest - The file's destination, which picks the marker style.
 * @param content - The file's text.
 * @returns The block's body, or `undefined` when the file has no complete block.
 */
export const readBlock = (dest: string, content: string): string | undefined =>
  locate(content, markersFor(dest))?.body;

/**
 * Write a managed block into a file, keeping the repo's own lines. A file
 * with no block gets one at the top, its own lines kept below it.
 *
 * @param dest - The file's destination, which picks the marker style.
 * @param content - The file's text; empty for a new file.
 * @param body - The block's body.
 * @returns The file's new text.
 */
export const writeBlock = (
  dest: string,
  content: string,
  body: string,
): string => {
  const markers = markersFor(dest);
  const { start, end, pad } = markers;
  const block = `${start}\n${pad}${body}\n${pad}${end}\n`;
  const located = locate(content, markers);
  if (located !== undefined) return `${located.before}${block}${located.after}`;
  const rest = content.replace(/^\n+/, '');
  return rest.length > 0 ? `${block}\n${rest}` : block;
};
