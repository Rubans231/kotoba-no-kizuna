import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Springs } from './springs';
import type { SpringLook } from './springs';

const LOOK: SpringLook = { stiff: 200, drag: 7, weight: 8, air: 2.5, radius: 0.02, limit: 1.2, follow: 0.8 };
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

describe('what hangs and swings on someone', () => {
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

  it('is not flung out when the body spins round, nor ever bent further than it goes', () => {
    const { body, step, end } = hung({ ...LOOK, limit: 0.4 });
    for (let k = 0; k < 120; k++) {
      // As fast as the player turns, and then some.
      body.rotation.y += 14 / 60;
      step(1 / 60);
      // 0.2 m behind, as it hangs; out by no more than its joints allow.
      const out = Math.hypot(end().x, end().z);
      expect(out).toBeGreaterThan(0.05);
      expect(out).toBeLessThan(0.2 + 0.3);
      body.traverse((bone) => (bone as THREE.Bone).isBone && expect(2 * Math.acos(Math.min(1, Math.abs(bone.quaternion.w)))).toBeLessThan(0.401));
    }
  });

  it('is not flung about when the player is put somewhere else', () => {
    const { body, step, end } = hung();
    for (let k = 0; k < 30; k++) step(1 / 60);
    body.position.set(300, 2, -80);
    step(1 / 60);
    expect(end().distanceTo(new THREE.Vector3(300, 1.5, -80.2))).toBeLessThan(0.001);
  });

  it('lays a skirt over the leg that is in front, between the legs too', () => {
    const body = new THREE.Group();
    body.position.y = 1;
    const bones = [0, 1, 2].map((k) => {
      const bone = new THREE.Bone();
      bone.position.set(0, k ? -0.2 : 0, k ? 0 : 0.1);
      return bone;
    });
    bones.reduce((above, bone) => (above.add(bone), bone));
    body.add(bones[0]);
    // One leg straight down, the other 30 cm ahead at the knee; the skirt's front hangs between them.
    const legs = [0, 0.3].map((ahead, k) => [0, -0.4, -0.8].map((y, j) => {
      const joint = new THREE.Group();
      joint.position.set(k ? 0.1 : -0.1, y, j ? ahead : 0);
      body.add(joint);
      return joint;
    }));
    const springs = new Springs();
    springs.add(bones, LOOK, [], { middle: body, legs, radius: 0.05 });
    for (let k = 0; k < 120; k++) {
      body.updateMatrixWorld(true);
      springs.update(1 / 60, body, STILL, 0);
    }
    body.updateMatrixWorld(true);
    expect(bones[2].getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(0.17);
    const end = bones[2].localToWorld(new THREE.Vector3(0, -0.2, 0));
    expect(end.z).toBeGreaterThan(0.32);
  });

  it('lays a skirt\'s front forward over a lap, and leaves its back hanging', () => {
    const body = new THREE.Group();
    body.position.y = 1;
    const leg = [0, -0.4].map((y) => {
      const joint = new THREE.Group();
      joint.position.set(0.5, y, 0);
      body.add(joint);
      return joint;
    });
    const hang = (z: number) => {
      const bones = [0, 1].map((k) => new THREE.Bone().translateY(k ? -0.2 : 0).translateZ(k ? 0 : z));
      bones[0].add(bones[1]);
      body.add(bones[0]);
      return bones;
    };
    const [front, behind] = [hang(0.1), hang(-0.1)];
    const springs = new Springs();
    for (const bones of [front, behind]) springs.add(bones, LOOK, [], { middle: body, legs: [leg], radius: 0.01 });
    for (let k = 0; k < 180; k++) {
      body.updateMatrixWorld(true);
      springs.update(1 / 60, body, STILL, 0, 0, 1);
    }
    body.updateMatrixWorld(true);
    const at = (bone: THREE.Object3D) => bone.getWorldPosition(new THREE.Vector3());
    expect(at(front[1]).z).toBeGreaterThan(0.25);
    expect(at(front[1]).y).toBeGreaterThan(0.85);
    expect(at(behind[1]).y).toBeCloseTo(0.8, 1);
  });
});
