import { describe, expect, it } from 'vitest';
import { View, shoulder, shownAt } from './view';
import type { Point } from './view';

const target = { x: 0, y: 1.5, z: 0 };
/** A wall behind them, so far away: nothing beyond it (z) is free. */
const wall = (at: number) => (from: Point, to: Point) => (to.z <= at ? 1 : Math.max(0, (at - from.z) / (to.z - from.z)));
const settle = (view: View, clear: (a: Point, b: Point) => number, distance = 5.6, pitch = 0.1) => {
  for (let k = 0; k < 240; k++) view.place(target, 0, pitch, distance, 0.45, 1 / 60, clear);
};
/** How far beside the middle of the picture they are, as an angle. */
const offCentre = ({ eye, aim }: View) => Math.abs(Math.atan2(aim.x - eye.x, eye.z - aim.z) - Math.atan2(target.x - eye.x, eye.z - target.z));

describe('the camera', () => {
  it('has them in the middle when it is close, and looks past their shoulder from further away', () => {
    const view = new View();
    settle(view, () => 1, 2);
    expect(offCentre(view)).toBeLessThan(0.001);
    settle(view, () => 1, 6);
    expect(offCentre(view)).toBeGreaterThan(0.03);
    expect(shoulder(1.3)).toBe(0);
  });

  it('goes up with a wall at their back, instead of into their head', () => {
    for (const near of [0.1, 0.3, 0.5, 0.8, 1.1]) {
      const view = new View();
      settle(view, wall(near));
      expect(view.eye.z).toBeLessThanOrEqual(near + 1e-6);
      expect(view.away, `${near} m`).toBeGreaterThan(1.0);
      expect(view.eye.y).toBeGreaterThan(2);
    }
  });

  it('does not show what it would look into where there is no room at all', () => {
    const view = new View();
    settle(view, (from, to) => Math.min(1, 0.5 / Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)));
    expect(view.away).toBeLessThan(0.6);
    expect(shownAt(view.away)).toBe(0);
    expect(shownAt(1.2)).toBe(1);
  });

  it('comes in at once and goes out again without a jump, and is never behind the wall meanwhile', () => {
    const view = new View();
    settle(view, () => 1);
    let last = view.away;
    view.place(target, 0, 0.1, 5.6, 0.45, 1 / 60, wall(2));
    expect(view.eye.z).toBeLessThanOrEqual(2 + 1e-6);
    settle(view, wall(2));
    last = view.away;
    for (let k = 0; k < 200; k++) {
      view.place(target, 0, 0.1, 5.6, 0.45, 1 / 60, () => 1);
      expect(Math.abs(view.away - last)).toBeLessThan(0.3);
      last = view.away;
    }
    expect(view.away).toBeGreaterThan(5.4);
  });
});
