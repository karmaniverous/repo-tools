/**
 * Merged JSON: the template is merged over the repo's file, so the repo may
 * add keys and the template wins where they meet. Objects merge key by
 * key; an array is the template's items, then the repo's others; any other
 * value is the template's. Pure.
 *
 * @module
 */
import { isDeepStrictEqual } from 'node:util';

import { isObject } from './json';

/**
 * Merge a template value over a repo value.
 *
 * @param repo - The repo's value, if any.
 * @param template - The template's value.
 * @returns The merged value: the template's keys in its order, then the repo's own.
 */
export const mergeJson = (repo: unknown, template: unknown): unknown => {
  if (isObject(template)) {
    const base = isObject(repo) ? repo : {};
    return Object.fromEntries([
      ...Object.entries(template).map(([key, value]) => [
        key,
        mergeJson(Object.hasOwn(base, key) ? base[key] : undefined, value),
      ]),
      ...Object.entries(base).filter(([key]) => !Object.hasOwn(template, key)),
    ]);
  }
  if (Array.isArray(template)) {
    const items: unknown[] = template;
    const own: unknown[] = Array.isArray(repo) ? repo : [];
    return [
      ...items,
      ...own.filter((item) => !items.some((t) => isDeepStrictEqual(t, item))),
    ];
  }
  return template;
};
