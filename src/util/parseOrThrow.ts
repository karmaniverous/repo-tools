/**
 * Validates a value against a Zod schema, failing with a readable message
 * that names where the value came from (Zod's issues one per line, not JSON).
 *
 * @module
 */
import { z } from 'zod';

/**
 * Parse `value` with `schema`, or throw.
 *
 * @param schema - The schema the value must satisfy.
 * @param value - The value to check.
 * @param where - What the value is (a file, a factory), the error's prefix.
 * @returns The parsed value, defaults applied.
 * @throws Error naming `where` and listing every issue.
 */
export const parseOrThrow = <S extends z.ZodType>(
  schema: S,
  value: unknown,
  where: string,
): z.output<S> => {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new Error(`${where}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
};
