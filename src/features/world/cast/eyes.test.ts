import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EyeLights } from './eyes';

function looking() {
  const head = new THREE.Group();
  const lights = new EyeLights();
  let t = 0;
  const step = (dt = 1 / 60, gazeX = 0, blinking = false) => {
    t += dt;
    head.updateMatrixWorld(true);
    lights.update(t, dt, head, gazeX, 0, blinking);
  };
  for (let k = 0; k < 120; k++) step();
  return { head, lights, step };
}

describe('the lights in an eye', () => {
  it('hardly move while nothing does', () => {
    const { lights, step } = looking();
    for (let k = 0; k < 120; k++) {
      step();
      for (const v of [lights.shine.x, lights.shine.y, lights.glints.x, lights.glints.y]) expect(Math.abs(v)).toBeLessThan(0.02);
    }
  });

  it('stay behind as the head sets off, swing past as it stops, and settle', () => {
    const { head, lights, step } = looking();
    let behind = 0;
    for (let k = 0; k < 12; k++) {
      head.position.x += 0.02;
      step();
      behind = Math.min(behind, lights.shine.x);
    }
    expect(behind).toBeLessThan(-0.03);
    let past = 0;
    for (let k = 0; k < 30; k++) {
      step();
      past = Math.max(past, lights.shine.x);
    }
    expect(past).toBeGreaterThan(0.03);
    for (let k = 0; k < 300; k++) step();
    expect(Math.abs(lights.shine.x)).toBeLessThan(0.015);
  });

  it('never leave the iris, whatever happens, and are not thrown by being put somewhere else', () => {
    const { head, lights, step } = looking();
    head.position.set(300, 0, 40);
    step();
    step();
    expect(Math.hypot(lights.shine.x, lights.shine.y)).toBeLessThan(0.03);
    for (let k = 0; k < 200; k++) {
      head.position.y = Math.sin(k * 1.3) * 0.3;
      head.rotation.y += 0.4;
      step(1 / 30, k % 2 ? 1 : -1);
      for (const v of [lights.shine.x, lights.shine.y]) expect(Math.abs(v)).toBeLessThan(0.11);
      expect(Math.abs(lights.wobble)).toBeLessThan(0.3);
    }
  });

  it('are squashed by a blink', () => {
    const { lights, step } = looking();
    let most = 0;
    for (let k = 0; k < 20; k++) {
      step(1 / 60, 0, k < 8);
      most = Math.max(most, Math.abs(lights.wobble));
    }
    expect(most).toBeGreaterThan(0.04);
  });
});
