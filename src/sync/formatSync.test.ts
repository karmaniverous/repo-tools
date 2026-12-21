import { describe, expect, it } from 'vitest';

import { formatSync } from './formatSync.ts';
import type { SyncReport } from './syncRepo.ts';

const detection: SyncReport['detection'] = {
  root: '/r',
  shape: 'root',
  packages: [
    { dir: '.', name: 'lib', kinds: ['library'], bin: false, template: false },
  ],
};

describe('formatSync', () => {
  it('prints the detection, a line per file with any note and diff, and the check result', () => {
    const text = formatSync(
      {
        detection,
        ok: false,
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
        'sync --check: 1 file(s) differ; run repo-tools sync',
      ].join('\n'),
    );
  });

  it.each([
    [true, 'sync --check: every synced file is current'],
    [false, 'sync: done'],
  ])(
    'summarises a clean run (check %s) and says when there are no files',
    (check, summary) => {
      expect(formatSync({ detection, ok: true, results: [] }, check)).toMatch(
        new RegExp(`files:\\n  none\\n\\n${summary}$`),
      );
    },
  );
});
