import { describe, expect, it } from 'vitest';

import { formatSync } from './formatSync.ts';
import type { SyncReport } from './syncRepo.ts';

const detection: SyncReport['detection'] = {
  root: '/r',
  shape: 'root',
  packages: [
    {
      dir: '.',
      name: 'lib',
      kinds: ['library'],
      bin: false,
      api: true,
      template: false,
      releases: false,
    },
  ],
};

describe('formatSync', () => {
  it('prints the detection, a line per file with any note and diff, and the check result', () => {
    const text = formatSync(
      {
        detection,
        ok: false,
        problems: ['.release-it.ts is wrong'],
        results: [
          { dest: 'CLAUDE.md', ownership: 'whole', status: 'unchanged' },
          {
            dest: 'AGENTS.md',
            ownership: 'managed-block',
            status: 'differs',
            diff: '--- a\n+++ b\n',
          },
          {
            dest: 'p/package.json',
            ownership: 'managed-keys',
            status: 'skipped',
            note: 'no file to manage',
          },
        ],
      },
      true,
    );
    expect(text).toBe(
      [
        'shape: root',
        '  . (lib): library',
        '',
        'files:',
        '  unchanged  CLAUDE.md',
        '  differs    AGENTS.md',
        '--- a\n+++ b',
        '  skipped    p/package.json (no file to manage)',
        '',
        'release config:',
        '  .release-it.ts is wrong',
        '',
        'sync --check: 1 file(s) differ; run repo-tools sync',
        'sync --check: 1 release config problem(s) to fix by hand',
      ].join('\n'),
    );
  });

  it('counts only what failed', () => {
    const text = formatSync(
      { detection, ok: false, problems: ['a', 'b'], results: [] },
      true,
    );
    expect(text).toMatch(
      /\n {2}a\n {2}b\n\nsync --check: 2 release config problem\(s\) to fix by hand$/,
    );
    expect(text).not.toContain('differ');
  });

  it.each([
    [true, 'sync --check: every synced file is current'],
    [false, 'sync: done'],
  ])(
    'summarises a clean run (check %s) and says when there are no files',
    (check, summary) => {
      expect(
        formatSync({ detection, ok: true, problems: [], results: [] }, check),
      ).toMatch(new RegExp(`files:\\n  none\\n\\n${summary}$`));
    },
  );
});
