import { describe, expect, it } from 'vitest';
import { bobAt, footAt, reach, strideAt } from './gait';

const SPEEDS = [0.5, 1.4, 2.5, 4, 6.5, 9.5, 13.3];

describe("the hero's stride", () => {
  it('plants its feet: on the ground they go back as fast as the body goes forward', () => {
    for (const speed of SPEEDS) {
      const stride = strideAt(speed);
      const step = 0.002;
      for (let phase = 0; phase + step < stride.duty; phase += 0.01) {
        const [a, b] = [footAt(phase, speed, stride), footAt(phase + step, speed, stride)];
        expect(a.planted).toBe(true);
        expect((a.z - b.z) / (step / stride.cadence)).toBeCloseTo(speed, 3);
      }
    }
  });

  it('never asks for more than a leg has', () => {
    // 0.8 m from the hip to the ankle, the hip some 0.75 m above it.
    for (const speed of SPEEDS) expect(reach(speed, strideAt(speed))).toBeLessThan(1);
  });

  it('goes round without a jump, and never under the ground', () => {
    for (const speed of SPEEDS) {
      const stride = strideAt(speed);
      let last = footAt(-0.001, speed, stride);
      for (let phase = 0; phase <= 1; phase += 0.001) {
        const foot = footAt(phase, speed, stride);
        expect(Math.abs(foot.z - last.z)).toBeLessThan(0.02);
        expect(Math.abs(foot.y - last.y)).toBeLessThan(0.012);
        expect(Math.abs(foot.pitch - last.pitch)).toBeLessThan(0.05);
        expect(foot.y).toBeGreaterThan(-0.001);
        last = foot;
      }
    }
  });

  it('walks with a foot always down, and runs with both off the ground at times', () => {
    expect(strideAt(1.4).duty).toBeGreaterThan(0.5);
    expect(strideAt(4).duty).toBeLessThan(0.5);
    expect(strideAt(9.5).cadence).toBeGreaterThan(strideAt(4).cadence);
    // Faster than the table goes: as its last.
    expect(strideAt(40)).toEqual(strideAt(14));
  });

  it('is highest over the foot walking, and lowest running', () => {
    const over = (speed: number) => bobAt(strideAt(speed).duty / 2, speed, strideAt(speed));
    expect(over(1.4)).toBeGreaterThan(0);
    expect(over(5)).toBeLessThan(0);
    expect(over(0)).toBeCloseTo(0);
  });
});
