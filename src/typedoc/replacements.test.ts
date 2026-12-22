import { describe, expect, it } from 'vitest';

import base from '../../typedoc/base.json';
import { replaceText } from './replacements.ts';

describe('replaceText', () => {
  it('drops what TYPEDOC_EXCLUDE marks, each block on its own', () => {
    expect(
      replaceText(
        'a<!-- TYPEDOC_EXCLUDE -->\nb\n<!-- /TYPEDOC_EXCLUDE -->c<!-- TYPEDOC_EXCLUDE -->d<!-- /TYPEDOC_EXCLUDE -->e',
        base.replaceText,
      ),
    ).toBe('ace');
  });

  it('replaces every match by default, one replacement after another', () => {
    expect(
      replaceText('aab', {
        replacements: [
          { pattern: 'a', replace: 'b' },
          { pattern: 'b', flags: '', replace: 'c' },
        ],
      }),
    ).toBe('cbb');
  });

  it('changes nothing without replacements', () => {
    expect(replaceText('a', {})).toBe('a');
  });
});
