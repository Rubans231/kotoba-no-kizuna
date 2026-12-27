import { describe, expect, it } from 'vitest';
import { Feet } from './feet';
import { STANCES } from './idle';
import { JOG, SPRINT, WALK, move } from './locomotion';

const rests = { left: STANCES.easy.left, right: STANCES.easy.right };

describe('feet', () => {
  it('stay where they stand while the body sways and turns over them, and step when it has gone too far', () => {
    const feet = new Feet();
    const body = { x: 0, z: 0, facing: 0 };
    feet.update(1 / 60, 0, body, rests, 0.03, 0);
    const before = feet.left.at.clone();
    body.x = 0.03;
    feet.update(1 / 60, 0, body, rests, 0.03, 0);
    // In the world it hasn't moved: under the body it is 3 cm further the other way.
    expect(feet.left.at.x).toBeCloseTo(before.x - 0.03);
    expect(feet.left.planted).toBe(true);
    body.facing = 1.2;
    let lifted = 0;
    for (let k = 0; k < 120; k++) {
      feet.update(1 / 60, 0, body, rests, 0.03, 0);
      // One at a time.
      expect(feet.left.planted || feet.right.planted).toBe(true);
      lifted = Math.max(lifted, feet.left.at.y, feet.right.at.y);
    }
    expect(lifted).toBeGreaterThan(0.02);
    expect(feet.left.at.x).toBeCloseTo(rests.left.aside, 1);
    expect(feet.right.turn).toBeCloseTo(-rests.right.out, 1);
  });

  it('come to stand after a jog without a slide: whatever is down stays put', () => {
    const feet = new Feet();
    const body = { x: 0, z: 0, facing: 0 };
    let v = { x: 0, z: 0 };
    let last: { x: number; down: boolean }[] = [];
    let worst = 0;
    for (let k = 0; k < 360; k++) {
      const dt = 1 / 60;
      v = move(v, { x: 0, z: k < 150 ? JOG : 0 }, dt);
      body.z += v.z * dt;
      feet.update(dt, v.z, body, rests, 0.03, 0);
      const now = [feet.left, feet.right].map((f) => ({ x: f.at.z + body.z, down: f.planted }));
      // How far a foot that is down moved over the ground in a frame.
      if (k > 0) now.forEach((f, i) => f.down && last[i].down && (worst = Math.max(worst, Math.abs(f.x - last[i].x))));
      last = now;
    }
    expect(v.z).toBe(0);
    expect(worst).toBeLessThan(0.0001);
    expect(feet.left.at.z).toBeCloseTo(rests.left.ahead, 1);
  });

  it('never end a stop in a lunge, whichever foot is where as they let go', () => {
    const LEG = 0.8;
    for (const fast of [WALK, JOG, SPRINT]) {
      let lowest = 0;
      for (let until = 120; until < 165; until++) {
        const feet = new Feet();
        const body = { x: 0, z: 0, facing: 0 };
        let v = { x: 0, z: 0 };
        for (let k = 0; k < until + 150; k++) {
          const before = v.z;
          v = move(v, { x: 0, z: k < until ? fast : 0 }, 1 / 60);
          body.z += v.z / 60;
          feet.update(1 / 60, v.z, body, rests, 0.03, 0, (v.z - before) * 60);
          // How far the hips come down for both feet to reach the ground.
          if (k > until && v.z < 1.5) for (const f of [feet.left, feet.right]) if (f.planted) lowest = Math.max(lowest, LEG - f.at.y - Math.sqrt(Math.max(0, LEG ** 2 - f.at.z ** 2)));
        }
        expect(Math.abs(feet.left.at.z - feet.right.at.z)).toBeLessThan(0.2);
      }
      expect(lowest, `from ${fast} m/s`).toBeLessThan(0.18);
    }
  });
});
