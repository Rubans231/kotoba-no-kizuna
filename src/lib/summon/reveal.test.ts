import { describe, expect, it } from 'vitest';
import { REEL } from './reel';
import { reelOrder, revealTimeline, summonLine, tickAt } from './reveal';

describe('the summon reel', () => {
  it('keeps to the sound: ticks rise, and the reel stops after the last', () => {
    expect(REEL.ticks[0]).toBe(0);
    for (let k = 1; k < REEL.ticks.length; k++) expect(REEL.ticks[k]).toBeGreaterThan(REEL.ticks[k - 1]);
    expect(REEL.stop).toBeGreaterThan(REEL.ticks.at(-1)!);
    // It slows down at the end: the last gaps are the longest.
    const gaps = REEL.ticks.slice(1).map((t, k) => t - REEL.ticks[k]);
    expect(gaps.at(-1)!).toBeGreaterThan(gaps[10]);
  });

  it('knows which tick is showing', () => {
    expect(tickAt(-0.1)).toBe(-1);
    expect(tickAt(0)).toBe(0);
    expect(tickAt(REEL.ticks[5] + 0.001)).toBe(5);
    expect(tickAt(99)).toBe(REEL.ticks.length - 1);
  });

  it('ends on the one pulled, and never shows the same one twice in a row', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let run = 0; run < 200; run++) {
      const order = reelOrder(['a', 'b', 'c', 'pulled'], 'pulled', 26, random);
      expect(order).toHaveLength(26);
      expect(order.at(-1)).toBe('pulled');
      expect(order.slice(0, -1)).not.toContain('pulled');
      for (let k = 1; k < order.length; k++) expect(order[k]).not.toBe(order[k - 1]);
    }
  });

  it('shows only her when there is nobody else', () => {
    expect(reelOrder([], 'solo', 5)).toEqual(['solo', 'solo', 'solo', 'solo', 'solo']);
    expect(reelOrder(['x'], 'solo', 4)).toEqual(['x', 'x', 'x', 'solo']);
  });

  it('holds the rarer ones longer', () => {
    const [a, b, c] = ([3, 4, 5] as const).map(revealTimeline);
    expect(a.total).toBeLessThan(b.total);
    expect(b.total).toBeLessThan(c.total);
    expect(a.stop).toBeLessThan(a.fill);
    expect(a.fill).toBeLessThan(a.splash);
  });

  it('has something to say', () => {
    expect(summonLine(() => 0).length).toBeGreaterThan(10);
  });
});
