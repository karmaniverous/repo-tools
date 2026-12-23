import { describe, expect, it } from 'vitest';

import { registryConfig } from './registryConfig.ts';

describe('registryConfig', () => {
  it('keeps registries and their settings, and nothing else', () => {
    expect(
      registryConfig(
        [
          '# the scope',
          '@acme:registry=https://npm.example.com',
          ';@old:registry=https://old.example.com',
          'registry = https://mirror.example.com',
          '//npm.example.com/:_authToken=abc',
          'legacy-peer-deps=true',
          'registry-extra=x',
          '',
        ].join('\r\n'),
        {},
      ),
    ).toBe(
      '@acme:registry=https://npm.example.com\nregistry = https://mirror.example.com\n//npm.example.com/:_authToken=abc\n',
    );
  });

  it.each([
    ['${TOKEN}', { TOKEN: 'x' }, true],
    ['${TOKEN}', {}, false],
    ['${USER_NAME}:${TOKEN}', { TOKEN: 'x' }, false],
    ['${TOKEN?}', {}, true],
    ['${ACME-TOKEN}', {}, false],
  ])('a value of %s with %j is kept: %s', (value, env, kept) => {
    const line = `//npm.example.com/:_authToken=${value}\n`;
    expect(registryConfig(line, env)).toBe(kept ? line : '');
  });
});
