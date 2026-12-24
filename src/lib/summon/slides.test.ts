import { describe, expect, it } from 'vitest';
import { BOARD_SIZE } from '../board';
import { bestRarity, confetti, duration, RARITY_EFFECTS, slidesFor } from './slides';

describe('summon slides', () => {
  it('has a slideshow for each banner, each with sounds', () => {
    for (const kind of ['board', 'roulette', 'lights'] as const) {
      const slides = slidesFor(kind, { rarity: 4 });
      expect(slides.length).toBeGreaterThan(3);
      expect(new Set(slides.map((s) => s.id)).size).toBe(slides.length);
      expect(slides.every((s) => s.ms > 0 && s.caption)).toBe(true);
      expect(slides.filter((s) => s.sfx).length).toBeGreaterThan(2);
    }
  });

  it('walks the token tile by tile, as far as the die says, and lands where the roll ends', () => {
    const slides = slidesFor('board', { rarity: 4 }, { from: 22, die: 4, to: 2 });
    const tiles = slides.flatMap((s) => (s.tile === undefined ? [] : [s.tile]));
    expect(tiles).toEqual([22, 22, 23, 0, 1, 2, 2]);
    expect(slides.filter((s) => s.sfx === 'step')).toHaveLength(4);
    expect(slides.at(-1)?.sfx).toBe('land');
    expect(slides[1].glyph).toBe('⚃');
    expect(Math.max(...tiles)).toBeLessThan(BOARD_SIZE);
  });

  it('only moves forward on the lights, and alternates green and red', () => {
    const slides = slidesFor('lights', { rarity: 3 });
    const progress = slides.map((s) => s.progress ?? 0);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(slides.at(-1)?.progress).toBe(1);
    expect(slides.some((s) => s.light === 'red')).toBe(true);
    expect(slides.some((s) => s.light === 'green')).toBe(true);
  });

  it('catches you moving on red when only an item comes out, and sends you back', () => {
    const slides = slidesFor('lights', { rarity: null, message: 'an item' });
    const fails = slides.filter((s) => s.fail).map((s) => s.fail);
    expect(fails).toEqual(['caught', 'portal', 'back']);
    const caught = slides.find((s) => s.fail === 'caught')!;
    // Seen on red, having moved since the last slide.
    expect(caught.light).toBe('red');
    expect(caught.progress).toBeGreaterThan(slides[slides.indexOf(caught) - 1].progress! - 0.2);
    expect(slides.at(-1)?.progress).toBe(0);
    // A companion still makes it to the gate.
    expect(slidesFor('lights', { rarity: 3 }).some((s) => s.fail)).toBe(false);
  });

  it('ends the roulette on a bang for a hit and on a click for a miss', () => {
    expect(slidesFor('roulette', { rarity: 3 }).at(-1)?.sfx).toBe('pop');
    expect(slidesFor('roulette', { rarity: null }).at(-1)?.sfx).toBe('miss');
  });

  it('makes the rarer ones bigger and longer', () => {
    const [a, b, c] = [3, 4, 5].map((r) => RARITY_EFFECTS[r as 3 | 4 | 5]);
    expect(a.ms).toBeLessThan(b.ms);
    expect(b.ms).toBeLessThan(c.ms);
    expect(c.flash && c.shake && c.rays).toBe(true);
    expect(a.flash || a.shake).toBe(false);
    expect(a.particles).toBeLessThan(c.particles);
    expect(duration(slidesFor('board', { rarity: 3 }, { from: 0, die: 3, to: 3 }))).toBeGreaterThan(3000);
  });

  it('makes the same confetti each time', () => {
    expect(confetti(5)).toEqual(confetti(5));
    expect(confetti(7)).toHaveLength(7);
  });

  it('shows the best of a batch', () => {
    expect(bestRarity([3, 3, 4])).toBe(4);
    expect(bestRarity([1, 2])).toBe(3);
    expect(bestRarity([5, 3])).toBe(5);
  });
});
