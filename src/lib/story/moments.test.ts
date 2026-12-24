import { describe, expect, it } from 'vitest';
import { MOMENT_AFTER_REPLIES, MOMENT_CHANCE, MOMENT_GAP_MS, momentDue } from './moments';

describe('moments', () => {
  const now = 1_000_000_000;
  it('waits for a few replies, and a while since the last, and then only by chance', () => {
    expect(momentDue(now, 0, MOMENT_AFTER_REPLIES, 0)).toBe(true);
    expect(momentDue(now, 0, MOMENT_AFTER_REPLIES - 1, 0)).toBe(false);
    expect(momentDue(now, now - MOMENT_GAP_MS + 1, 99, 0)).toBe(false);
    expect(momentDue(now, 0, 99, MOMENT_CHANCE)).toBe(false);
  });
});
