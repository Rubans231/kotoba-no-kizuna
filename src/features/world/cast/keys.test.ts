import { describe, expect, it } from 'vitest';
import { Loose, loop, track } from './keys';
import type { Key } from './keys';

describe('keyframes', () => {
  const keys: Key[] = [[0.05, 0], [0.2, 1], [0.3, 0.9], [0.7, -0.5]];

  it('go through every key, never past one, and round without a seam', () => {
    const curve = loop(keys);
    for (const [at, value] of keys) {
      expect(curve(at)).toBeCloseTo(value);
      expect(curve(at - 3)).toBeCloseTo(value);
    }
    let last = curve(-0.001);
    for (let at = 0; at <= 1.001; at += 0.001) {
      const now = curve(at);
      expect(now).toBeLessThan(1.0001);
      expect(now).toBeGreaterThan(-0.5001);
      expect(Math.abs(now - last)).toBeLessThan(0.02);
      last = now;
    }
  });

  it('of a track stay at its ends before and after', () => {
    const curve = track([[0.2, 0.3], [0.5, 1], [0.9, 0.1]]);
    expect([curve(0), curve(0.5), curve(1)]).toEqual([0.3, 1, 0.1]);
  });
});

describe('something loose', () => {
  it('goes past what it follows, and comes to rest on it', () => {
    const loose = new Loose(3, 0.4);
    let furthest = 0;
    for (let k = 0; k < 180; k++) furthest = Math.max(furthest, loose.to(1, 1 / 60));
    expect(furthest).toBeGreaterThan(1.1);
    expect(furthest).toBeLessThan(1.4);
    expect(loose.value).toBeCloseTo(1, 2);
  });

  it('swings the same at any frame rate, and a long frame throws nothing about', () => {
    const at = (fps: number) => {
      const loose = new Loose(4, 0.5);
      for (let k = 0; k < fps / 5; k++) loose.to(1, 1 / fps);
      return loose.value;
    };
    expect(at(20)).toBeCloseTo(at(200), 5);
    const loose = new Loose(6, 0.4);
    expect(Math.abs(loose.to(1, 2) - 1)).toBeLessThan(0.01);
  });
});
