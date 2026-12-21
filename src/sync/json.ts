/**
 * JSON helpers for synced files: parsing with errors that name the file,
 * a key-order-blind view for comparison, and printing through the repo's
 * own Prettier config so a written file passes `format:check`.
 *
 * @module
 */
import { parse, type ParseError, printParseErrorCode } from 'jsonc-parser';
import { format, resolveConfig } from 'prettier';

/**
 * Parse JSON, or JSON with comments and trailing commas when `comments` is set.
 *
 * @param text - The text.
 * @param where - What it is, for the error message.
 * @param comments - Whether comments and trailing commas are allowed (VS Code's JSONC).
 * @returns The value.
 * @throws Error naming `where`, the problem and its offset.
 */
export const parseJson = (
  text: string,
  where: string,
  comments = false,
): unknown => {
  const errors: ParseError[] = [];
  const value: unknown = parse(text, errors, {
    allowTrailingComma: comments,
    disallowComments: !comments,
    allowEmptyContent: false,
  });
  if (errors.length > 0) {
    const [{ error, offset }] = errors;
    throw new Error(
      `${where}: invalid JSON (${printParseErrorCode(error)} at offset ${String(offset)})`,
    );
  }
  return value;
};

/**
 * Whether a value is a plain JSON object (not an array or `null`).
 *
 * @param value - The value.
 * @returns `true` for an object.
 */
export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const sortKeys = (value: unknown): unknown =>
  isObject(value)
    ? Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, sortKeys(value[key])]),
      )
    : Array.isArray(value)
      ? value.map(sortKeys)
      : value;

/**
 * A JSON value as text with every object's keys sorted, so key order is
 * never a difference.
 *
 * @param value - The value.
 * @returns Its text, two-space indented.
 */
export const jsonView = (value: unknown): string =>
  JSON.stringify(sortKeys(value), null, 2);

/**
 * Print a JSON file as the repo's Prettier config formats it.
 *
 * @param value - The file's value.
 * @param path - The file's absolute path, which picks the parser and config.
 * @returns The file's text.
 */
export const printJson = async (
  value: unknown,
  path: string,
): Promise<string> =>
  format(JSON.stringify(value, null, 2), {
    ...(await resolveConfig(path)),
    filepath: path,
  });
