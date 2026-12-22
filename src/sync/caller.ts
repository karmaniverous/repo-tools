/**
 * Recognises the one repo a workflow template is not for: the repo whose
 * own workflow, at the same path, the template calls. Pure.
 *
 * @module
 */
import type { Destination } from './catalog.ts';

/**
 * Whether a destination would replace a repo's own reusable workflow with a
 * caller of it.
 *
 * @param destination - The destination and its templates for this repo.
 * @param githubRepo - The repo, `owner/repo`; `undefined` when it names none.
 * @returns `true` when a template calls the workflow at this path in this repo.
 */
export const callsItself = (
  { dest, templates }: Destination,
  githubRepo: string | undefined,
): boolean =>
  githubRepo !== undefined &&
  templates.some((t) =>
    t.content
      .toLowerCase()
      .includes(`uses: ${githubRepo}/${dest}@`.toLowerCase()),
  );
