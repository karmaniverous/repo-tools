import { describe, expect, it } from 'vitest';

import { formatDetection } from './format.ts';

describe('formatDetection', () => {
  it('prints the shape, then each package with its kinds and bin', () => {
    expect(
      formatDetection({
        root: '/r',
        shape: 'workspaces',
        packages: [
          {
            dir: 'packages/service',
            name: 'svc',
            kinds: ['library', 'service'],
            bin: true,
            api: true,
            template: false,
            releases: true,
          },
          {
            dir: 'packages/web',
            name: 'web',
            kinds: ['app'],
            bin: false,
            api: true,
            template: false,
            releases: true,
          },
          {
            dir: 'packages/template',
            kinds: [],
            bin: false,
            api: true,
            template: true,
            releases: false,
          },
        ],
      }),
    ).toBe(
      [
        'shape: workspaces',
        '  packages/service (svc): library, service, bin',
        '  packages/web (web): app, releases',
        '  packages/template: no kinds; template package, no synced files',
      ].join('\n'),
    );
  });

  it('says so when a workspaces repo has no packages', () => {
    expect(
      formatDetection({ root: '/r', shape: 'workspaces', packages: [] }),
    ).toBe('shape: workspaces\n  no packages');
  });
});
