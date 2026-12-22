/**
 * Reads the GitHub repo a `package.json` `repository` field names. Pure.
 *
 * @module
 */
import { z } from 'zod';

import { parseOrThrow } from './parseOrThrow.ts';

const repositorySchema = z
  .union([z.string(), z.object({ url: z.string() })])
  .optional();

/**
 * The GitHub `owner/repo` a `repository` field names.
 *
 * @param repository - The field, in either npm form.
 * @param where - The file it is in, for the error message.
 * @returns `owner/repo`, or `undefined` when it names no GitHub repo.
 * @throws Error naming the file when the field is in neither form.
 */
export const githubRepoOf = (
  repository: unknown,
  where: string,
): string | undefined => {
  const field = parseOrThrow(
    repositorySchema,
    repository,
    `${where} repository`,
  );
  const url = typeof field === 'string' ? field : field?.url;
  const match = url?.match(
    /github(?:\.com)?[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?$/,
  );
  return match ? `${match[1]}/${match[2]}` : undefined;
};
