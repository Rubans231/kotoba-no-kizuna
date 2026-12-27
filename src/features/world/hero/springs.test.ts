import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Springs } from './springs';
import type { SpringLook } from './springs';

const LOOK: SpringLook = { stiff: 200, drag: 7, weight: 8, air: 2.5, radius: 0.02 };
const STILL = new THREE.Vector3();

/** A body with a tail of bones hanging from it, 10 cm each. */
function hung(look = LOOK, thick = 0) {
  const body = new THREE.Group();
  body.position.y = 2;
  const bones: THREE.Bone[] = [];
  for (let k = 0; k < 5; k++) {
    const bone = new THREE.Bone();
    // From behind the body, as a ponytail is.
    bone.position.set(0, k ? -0.1 : 0, k ? 0 : -0.2);
    (bones[k - 1] ?? body).add(bone);
    bones.push(bone);
  }
  const to = new THREE.Group();
  to.position.y = -1;
  body.add(to);
  const springs = new Springs();
  springs.add(bones, look, thick ? [{ from: body, to, radius: thick }] : []);
  const step = (dt: number, floor = -10) => {
    body.updateMatrixWorld(true);
    springs.update(dt, body, STILL, floor);
    body.updateMatrixWorld(true);
  };
  const end = () => bones[4].localToWorld(new THREE.Vector3(0, -0.1, 0));
  return { body, step, end };
}

describe('what swings on the hero', () => {
  it('hangs as modelled, and keeps its length', () => {
    const { body, step, end } = hung();
    for (let k = 0; k < 120; k++) step(1 / 60);
    expect(end().distanceTo(new THREE.Vector3(0, 1.5, -0.2))).toBeLessThan(0.001);
    for (let k = 0; k < 60; k++) {
      body.position.x += 0.1;
      step(1 / 60);
    }
    expect(end().distanceTo(body.localToWorld(new THREE.Vector3(0, 0, -0.2)))).toBeLessThanOrEqual(0.5001);
  });

  it('trails the same at 20 frames a second as at 144', () => {
    const trail = (fps: number) => {
      const { body, step, end } = hung();
      for (let k = 0; k < fps * 2; k++) {
        body.position.z += 6 / fps;
        step(1 / fps);
      }
      return body.position.z - 0.2 - end().z;
    };
    const [slow, fast] = [trail(20), trail(144)];
    expect(fast).toBeGreaterThan(0.05);
    expect(Math.abs(slow - fast)).toBeLessThan(0.03);
  });

  it('swings back when the body stops', () => {
    const { body, step, end } = hung();
    for (let k = 0; k < 120; k++) {
      body.position.z += 0.1;
      step(1 / 60);
    }
    for (let k = 0; k < 240; k++) step(1 / 60);
    expect(Math.abs(body.position.z - 0.2 - end().z)).toBeLessThan(0.005);
  });

  it('stays out of the body and off the floor', () => {
    const { body, step, end } = hung(LOOK, 0.15);
    for (let k = 0; k < 120; k++) {
      // Backwards: the air presses it against the back.
      body.position.z -= 0.1;
      step(1 / 60);
      const at = end();
      expect(Math.hypot(at.x - body.position.x, at.z - body.position.z)).toBeGreaterThan(0.16);
    }
    const low = hung();
    for (let k = 0; k < 60; k++) low.step(1 / 60, 1.7);
    expect(low.end().y).toBeGreaterThan(1.65);
  });

  it('is not flung about when the player is put somewhere else', () => {
    const { body, step, end } = hung();
    for (let k = 0; k < 30; k++) step(1 / 60);
    body.position.set(300, 2, -80);
    step(1 / 60);
    expect(end().distanceTo(new THREE.Vector3(300, 1.5, -80.2))).toBeLessThan(0.001);
  });
});
