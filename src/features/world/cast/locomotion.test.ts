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

  it('is as fast as they want within a step or two, and the same at any frame rate', () => {
    const after = (fps: number, seconds: number) => {
      let v = STAND;
      for (let k = 0; k < fps * seconds; k++) v = move(v, { x: 0, z: SPRINT }, 1 / fps);
      return v.z;
    };
    expect(after(60, 0.1)).toBeGreaterThan(WALK * 0.8);
    expect(after(60, 0.45)).toBeGreaterThan(JOG);
    expect(after(60, 1)).toBeCloseTo(SPRINT, 1);
    expect(Math.abs(after(30, 0.2) - after(150, 0.2))).toBeLessThan(0.4);
  });

  it('goes from a walk to a jog and back through the paces between', () => {
    for (const [from, to] of [[WALK, JOG], [JOG, WALK]]) {
      let v = { x: 0, z: from };
      let between = 0;
      while (Math.abs(v.z - to) > 0.01) {
        v = move(v, { x: 0, z: to }, 1 / 60);
        between += 1 / 60;
      }
      expect(between).toBeGreaterThan(0.25);
      expect(between).toBeLessThan(0.5);
    }
  });

  it('goes where they steer at once, and loses no speed on the way', () => {
    for (const fast of [WALK, JOG, SPRINT])
      for (const [x, z] of [[1, 0], [-0.7, 0.7], [0.02, -1]]) {
        let v = { x: 0, z: fast };
        const long = Math.hypot(x, z);
        const wanted = { x: (x / long) * fast, z: (z / long) * fast };
        for (let k = 0; k < 9; k++) {
          v = move(v, wanted, 1 / 60);
          expect(Math.hypot(v.x, v.z)).toBeCloseTo(fast, 5);
        }
        expect(v.x).toBeCloseTo(wanted.x, 3);
        expect(v.z).toBeCloseTo(wanted.z, 3);
      }
  });

  it('sets off the way they want, not the way they last went', () => {
    const v = move({ x: 0, z: 0.03 }, { x: -JOG, z: 0 }, 1 / 60);
    expect(v.x).toBeLessThan(0);
    expect(v.z).toBeCloseTo(0);
  });
});
