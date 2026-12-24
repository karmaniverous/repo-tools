import { describe, expect, it } from 'vitest';

import {
  detectKinds,
  hasApi,
  hasBin,
  isPublished,
  isTemplatePackage,
  makesReleases,
  type PackageFacts,
} from './kinds.ts';

const facts = (overrides: Partial<PackageFacts>): PackageFacts => ({
  dir: '.',
  manifest: {},
  hasViteConfig: false,
  ...overrides,
});

describe('detectKinds', () => {
  it.each<[string, Partial<PackageFacts>, string[]]>([
    ['a publishable root is a library', {}, ['library']],
    [
      'a private root with no Vite has no kinds',
      { manifest: { private: true } },
      [],
    ],
    [
      'private: false is still publishable',
      { manifest: { private: false } },
      ['library'],
    ],
    [
      'a published package at packages/service is library and service',
      { dir: 'packages/service' },
      ['library', 'service'],
    ],
    [
      'a private package at packages/service is a service only',
      { dir: 'packages/service', manifest: { private: true } },
      ['service'],
    ],
    [
      'packages/service nested deeper is not a service',
      { dir: 'packages/service/client' },
      ['library'],
    ],
    [
      'a private package with a vite.config file is an app',
      { manifest: { private: true }, hasViteConfig: true },
      ['app'],
    ],
    [
      'a private package depending on vite is an app',
      { manifest: { private: true, devDependencies: { vite: '^8.0.0' } } },
      ['app'],
    ],
    [
      'a runtime vite dependency also makes an app',
      { manifest: { private: true, dependencies: { vite: '^8.0.0' } } },
      ['app'],
    ],
    [
      'a publishable package built with Vite is a library, not an app',
      { hasViteConfig: true },
      ['library'],
    ],
  ])('%s', (_name, overrides, expected) => {
    expect(detectKinds(facts(overrides))).toEqual(expected);
  });
});

describe('hasApi', () => {
  it.each([
    [{ bin: 'cli.js' }, false],
    [{ bin: { a: 'a.js' }, exports: { '.': './index.js' } }, true],
    [{ bin: 'cli.js', main: 'index.js' }, true],
    [{ bin: 'cli.js', types: 'index.d.ts' }, true],
    [{}, true],
  ])('%j: %s', (manifest, expected) => {
    expect(hasApi(manifest)).toBe(expected);
  });
});

describe('hasBin', () => {
  it.each<[string, PackageFacts['manifest'], boolean]>([
    ['no bin', {}, false],
    ['a string bin', { bin: './dist/cli.js' }, true],
    ['an empty string bin', { bin: '' }, false],
    ['a bin map', { bin: { mycli: './dist/cli.js' } }, true],
    ['an empty bin map', { bin: {} }, false],
  ])('%s', (_name, manifest, expected) => {
    expect(hasBin(manifest)).toBe(expected);
  });
});

describe('isTemplatePackage', () => {
  it.each<[string, string[], boolean]>([
    ['undotted gitignore', ['package.json', 'gitignore'], true],
    ['undotted npmrc', ['package.json', 'npmrc'], true],
    ['undotted nvmrc', ['package.json', 'nvmrc'], true],
    [
      'only dotted files',
      ['package.json', '.gitignore', '.npmrc', '.nvmrc'],
      false,
    ],
    ['a name that merely contains a marker', ['gitignore.md'], false],
  ])('%s', (_name, files, expected) => {
    expect(isTemplatePackage(files)).toBe(expected);
  });
});

describe('isPublished', () => {
  it.each([
    [['library'], false, true],
    [['library', 'service'], false, true],
    [['library'], true, false],
    [['service'], false, false],
    [[], false, false],
  ] as const)('kinds %j, template %s: %s', (kinds, template, expected) => {
    expect(isPublished({ kinds, template })).toBe(expected);
  });
});

describe('makesReleases', () => {
  const releases = { scripts: { release: 'release-it' } };
  it.each<[string, Parameters<typeof makesReleases>[0], boolean]>([
    ['published', { kinds: ['library'], template: false, manifest: {} }, true],
    ['private', { kinds: ['app'], template: false, manifest: {} }, false],
    [
      'private, with a release script',
      { kinds: ['app'], template: false, manifest: releases },
      true,
    ],
    [
      'private, with only other scripts',
      {
        kinds: [],
        template: false,
        manifest: { scripts: { 'release:x': '' } },
      },
      false,
    ],
    [
      'a template with a release script',
      { kinds: ['library'], template: true, manifest: releases },
      false,
    ],
  ])('%s: %s', (_name, facts, expected) => {
    expect(makesReleases(facts)).toBe(expected);
  });
});
