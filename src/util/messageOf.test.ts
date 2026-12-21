import { describe, expect, it } from 'vitest';

import { messageOf } from './messageOf.ts';

describe('messageOf', () => {
  it("gives an Error's message, and anything else as a string", () => {
    expect(messageOf(new Error('boom'))).toBe('boom');
    expect(messageOf('plain')).toBe('plain');
    expect(messageOf(42)).toBe('42');
  });
});
