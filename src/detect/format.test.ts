import { describe, expect, it } from 'vitest';

import { formatDetection } from './format';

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
          },
          { dir: 'packages/template', kinds: [], bin: false },
        ],
      }),
    ).toBe(
      [
        'shape: workspaces',
        '  packages/service (svc): library, service, bin',
        '  packages/template: no kinds',
      ].join('\n'),
    );
  });

  it('says so when a workspaces repo has no packages', () => {
    expect(
      formatDetection({ root: '/r', shape: 'workspaces', packages: [] }),
    ).toBe('shape: workspaces\n  no packages');
  });
});
