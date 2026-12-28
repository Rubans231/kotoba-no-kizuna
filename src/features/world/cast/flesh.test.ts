import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Flesh } from './flesh';

function soft() {
  const body = new THREE.Group();
  const [under, over] = [new THREE.Bone(), new THREE.Bone()];
  under.position.set(0, 1, 0.1);
  over.position.set(0, 0, 0.06);
  body.add(under);
  under.add(over);
  const flesh = new Flesh();
  flesh.add(under, over, { under: [3.4, 0.26, 0.55, 0.024], over: [2.5, 0.17, 0.8, 0.036] });
  const step = (dt = 1 / 60) => {
    body.updateMatrixWorld(true);
    flesh.update(dt);
  };
  for (let k = 0; k < 10; k++) step();
  /** How far each is from its place. */
  const off = () => [under.position.y - 1, over.position.y];
  return { body, under, step, off };
}

describe('what is soft', () => {
  it('bounces in step with a run, the layer that stands out the most, and neither too far', () => {
    const { body, step, off } = soft();
    const most = [0, 0];
    for (let k = 0; k < 240; k++) {
      body.position.y = 0.035 * Math.sin((k / 60) * 3 * Math.PI * 2);
      body.position.z += 0.06;
      step();
      off().forEach((v, i) => (most[i] = Math.max(most[i], Math.abs(v))));
    }
    expect(most[0]).toBeGreaterThan(0.006);
    expect(most[1]).toBeGreaterThan(most[0] * 1.2);
    expect(most[0]).toBeLessThan(0.024);
    expect(most[1]).toBeLessThan(0.036);
  });

  it('goes on after the body stops, the upper layer for longer, and comes to rest where it was', () => {
    const { body, step, off } = soft();
    for (let k = 0; k < 6; k++) {
      body.position.y -= 0.03;
      step();
    }
    const last = [0, 0];
    for (let k = 0; k < 240; k++) {
      step();
      off().forEach((v, i) => Math.abs(v) > 0.0015 && (last[i] = k));
    }
    expect(last[0]).toBeGreaterThan(15);
    expect(last[1]).toBeGreaterThan(last[0]);
    off().forEach((v) => expect(Math.abs(v)).toBeLessThan(0.0005));
  });

  it('keeps its size, and is not thrown by being put somewhere', () => {
    const { body, under, step, off } = soft();
    body.position.set(40, 0, -12);
    step();
    step();
    off().forEach((v) => expect(Math.abs(v)).toBeLessThan(0.001));
    for (let k = 0; k < 60; k++) {
      body.position.y = 0.05 * Math.sin(k * 0.4);
      step();
      const { x, y, z } = under.scale;
      expect(x * y * z).toBeGreaterThan(0.97);
      expect(x * y * z).toBeLessThan(1.03);
    }
  });
});
