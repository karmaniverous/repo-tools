/**
 * The `kinds` option of the Vitest and release-it factories: the package kinds
 * the config serves, which add up. When a factory is given none it detects them as it
 * loads, from the package in the directory it is given (Decision 47).
 *
 * @module
 */
import { z } from 'zod';

import { detectKindsAt } from '../detect/kindsAt.ts';
import { type Kind, kindSchema } from '../detect/schema.ts';
import { parseOrThrow } from '../util/parseOrThrow.ts';

/** A factory's `kinds` option: distinct package kinds; detected when absent. */
export const kindsSchema = z
  .array(kindSchema)
  .refine((kinds) => new Set(kinds).size === kinds.length, 'kinds repeat')
  .optional();

/**
 * The kinds a factory serves: the ones it was given, validated, or else the
 * kinds Detection finds for the package in `dir`.
 *
 * @param given - The `kinds` option as written.
 * @param where - The factory, for error messages.
 * @param dir - The package directory to detect from.
 * @returns The kinds.
 * @throws Error on an unknown or repeated kind, or no valid `package.json` to detect from.
 */
export const resolveKinds = async (
  given: unknown,
  where: string,
  dir: string,
): Promise<Kind[]> =>
  parseOrThrow(kindsSchema, given, `${where}: kinds`) ??
  (await detectKindsAt(dir));
