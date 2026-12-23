/**
 * Plans one destination by its ownership: the part `repo-tools` owns as it
 * is now, as it should be, and the whole file to write when they differ.
 * Reads Prettier's config for JSON files; writes nothing.
 *
 * @module
 */
import type { Destination } from './catalog.ts';
import { jsonView, parseJson, printJson, rewriteJson } from './json.ts';
import {
  composeBlock,
  readBlock,
  withoutCopies,
  writeBlock,
} from './managedBlock.ts';
import { composePackageTemplate, planManagedKeys } from './managedKeys.ts';
import { mergeJson } from './mergedJson.ts';

/** What one destination compares and, when they differ, writes. */
export interface Plan {
  /** The owned part as it is; `undefined` when the file (or its block) is missing. */
  current: string | undefined;
  /** The owned part as it should be. */
  expected: string;
  /** The whole file to write. */
  next: string;
}

const planMergedJson = async (
  { dest, templates }: Destination,
  existing: string | undefined,
  path: string,
): Promise<Plan> => {
  const template = templates.reduce<unknown>(
    (value, t) => mergeJson(value, parseJson(t.content, t.source, true)),
    undefined,
  );
  const repo =
    existing === undefined ? undefined : parseJson(existing, dest, true);
  const merged = mergeJson(repo, template);
  return {
    current: repo === undefined ? undefined : jsonView(repo),
    expected: jsonView(merged),
    next:
      existing === undefined
        ? await printJson(merged, path)
        : await rewriteJson(existing, repo, merged, path),
  };
};

/**
 * Plan one destination.
 *
 * @param destination - The destination and its templates for this repo.
 * @param existing - The file's text (LF line endings), or `undefined` when missing.
 * @param path - The file's absolute path.
 * @returns The plan, or `undefined` for a `package.json` the repo does not have (it is the repo's to create).
 */
export const planDestination = async (
  destination: Destination,
  existing: string | undefined,
  path: string,
): Promise<Plan | undefined> => {
  const { dest, ownership, templates } = destination;
  const parts = templates.map((t) => t.content);
  switch (ownership) {
    case 'whole':
      return { current: existing, expected: parts[0], next: parts[0] };
    case 'seeded': {
      const kept = existing ?? parts[0];
      return { current: existing, expected: kept, next: kept };
    }
    case 'managed-block': {
      const body = composeBlock(parts);
      const text = existing ?? '';
      const current = readBlock(dest, text);
      const own = current === undefined ? withoutCopies(text, parts) : text;
      return { current, expected: body, next: writeBlock(dest, own, body) };
    }
    case 'managed-keys': {
      if (existing === undefined) return undefined;
      const plan = planManagedKeys(
        dest,
        existing,
        composePackageTemplate(templates),
      );
      return { ...plan, next: await printJson(plan.next, path) };
    }
    case 'merged-json':
      return planMergedJson(destination, existing, path);
  }
};
