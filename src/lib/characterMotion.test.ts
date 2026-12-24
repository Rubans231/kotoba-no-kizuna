import { describe, expect, it } from 'vitest';
import { EXPRESSIONS } from '../core/types/expression';
import { BODY_POSE, LipTracker, amplitude, mouthFallbacks, mouthForLevel, nextGlanceMs } from './characterMotion';

describe('characterMotion', () => {
  it('has a pose for every expression', () => {
    for (const e of EXPRESSIONS) expect(BODY_POSE[e]).toBeTruthy();
    expect(new Set(Object.values(BODY_POSE)).size).toBe(EXPRESSIONS.length);
  });
  it('opens the mouth with the voice in three steps', () => {
    expect(mouthForLevel(0)).toBe('closed');
    expect(mouthForLevel(0.05)).toBe('half');
    expect(mouthForLevel(0.2)).toBe('open');
  });
  it('falls back to a closer shape when a frame is missing', () => {
    expect(mouthFallbacks('open')).toEqual(['open', 'half', 'closed']);
    expect(mouthFallbacks('closed')).toEqual(['closed']);
  });
  it('scales and paces', () => {
    expect(amplitude('off')).toBe(0);
    expect(amplitude('subtle')).toBeLessThan(amplitude('full'));
    expect(nextGlanceMs(0)).toBeGreaterThan(3000);
    expect(nextGlanceMs(1)).toBeLessThan(10_000);
  });
});

describe('LipTracker', () => {
  it('reads the voice late', () => {
    const tracker = new LipTracker();
    tracker.push(1000, 0.2);
    // 50 ms later the level of 1000 is not yet due with a lag of 80.
    expect(tracker.at(1050, 80)).toBe('closed');
    let shape = 'closed';
    for (let t = 1100; t < 1300; t += 16) shape = tracker.at(t, 80);
    expect(shape).toBe('open');
  });

  it('does not flutter on a level that hovers at a threshold', () => {
    const tracker = new LipTracker();
    let changes = 0;
    let before = 'closed';
    for (let t = 0; t < 1200; t += 16) {
      tracker.push(t, t % 32 === 0 ? 0.095 : 0.075);
      const shape = tracker.at(t, 0);
      if (shape !== before) changes++;
      before = shape;
    }
    expect(changes).toBeLessThanOrEqual(2);
  });

  it('closes after the voice stops', () => {
    const tracker = new LipTracker();
    for (let t = 0; t < 300; t += 16) {
      tracker.push(t, 0.2);
      tracker.at(t, 0);
    }
    let shape = 'open';
    for (let t = 300; t < 800; t += 16) {
      tracker.push(t, 0);
      shape = tracker.at(t, 0);
    }
    expect(shape).toBe('closed');
  });
});
