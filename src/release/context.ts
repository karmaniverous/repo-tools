/**
 * git-cliff's context, the JSON it renders a changelog from. git-cliff
 * leaves a release with no commit out of it, and a release's own commit isn't
 * made yet when its changelog is written, so this adds that release. Pure.
 *
 * @module
 */
import { z } from 'zod';

/** What a git host adds to a release, under a key per host (`github`, …). */
const hostSchema = z.looseObject({ contributors: z.array(z.unknown()) });

/** What git-cliff renders, newest release first. */
const contextSchema = z.array(
  z.looseObject({ version: z.string().nullable() }),
);

/**
 * Add the release about to be made to git-cliff's context, when it isn't
 * there: empty, for the config to print as it prints any other.
 *
 * @param context - What `git-cliff --context` printed.
 * @param tag - The release's tag.
 * @returns The context with the release in it; as it was before a first release with nothing to list.
 */
export const withRelease = (context: string, tag: string): string => {
  const releases = contextSchema.parse(JSON.parse(context));
  if (releases.length === 0 || releases.some((r) => r.version === tag))
    return context;
  const [previous] = releases;
  const hosts = Object.entries(previous)
    .filter(([, value]) => hostSchema.safeParse(value).success)
    .map(([key]) => [key, { contributors: [] }] as const);
  const release = {
    ...previous,
    ...Object.fromEntries(hosts),
    version: tag,
    message: null,
    commit_id: null,
    commit_range: null,
    commits: [],
    statistics: null,
    submodule_commits: {},
    timestamp: Math.floor(Date.now() / 1000),
    previous,
  };
  return JSON.stringify([release, ...releases]);
};
