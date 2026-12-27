import { describe, expect, it } from 'vitest';
import { JOG, SPRINT, WALK, move, stopping } from './locomotion';
import { runningAt } from './gait';

const STAND = { x: 0, z: 0 };

describe('setting off and stopping', () => {
  it('takes longer to stop the faster they go, and never stops dead', () => {
    const [walk, jog, sprint] = [WALK, JOG, SPRINT].map((v) => stopping(v));
    expect(walk.seconds).toBeGreaterThan(0.25);
    expect(jog.seconds).toBeGreaterThan(0.6);
    expect(sprint.seconds).toBeGreaterThan(1);
    expect(sprint.seconds).toBeLessThan(1.8);
    expect(walk.metres).toBeLessThan(0.5);
    expect(sprint.metres).toBeLessThan(6);
  });

  it('slows from a jog through a walk', () => {
    let v = { x: 0, z: JOG };
    let walked = 0;
    while (v.z > 0) {
      v = move(v, STAND, 1 / 60);
      if (v.z > 0.2 && runningAt(v.z) === 0) walked += 1 / 60;
    }
    expect(walked).toBeGreaterThan(0.3);
  });

  it('picks up speed in about a second, and the same at any frame rate', () => {
    const after = (fps: number, seconds: number) => {
      let v = STAND;
      for (let k = 0; k < fps * seconds; k++) v = move(v, { x: 0, z: SPRINT }, 1 / fps);
      return v.z;
    };
    expect(after(60, 0.4)).toBeLessThan(SPRINT * 0.6);
    expect(after(60, 1.2)).toBeCloseTo(SPRINT, 1);
    expect(after(30, 0.5)).toBeCloseTo(after(144, 0.5), 1);
  });

  it('turns back by slowing first, without ever being faster than they want', () => {
    let v = { x: 0, z: JOG };
    let slowest = JOG;
    for (let k = 0; k < 60; k++) {
      v = move(v, { x: 0, z: -JOG }, 1 / 60);
      slowest = Math.min(slowest, Math.hypot(v.x, v.z));
      expect(Math.hypot(v.x, v.z)).toBeLessThan(JOG + 0.01);
    }
    expect(slowest).toBeLessThan(0.4);
    expect(v.z).toBeCloseTo(-JOG, 1);
  });
});
