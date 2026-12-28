import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Strands } from './strands';
import type { StrandLook } from './strands';

const LOOK: StrandLook = { stiff: [620, 18], drag: 5.2, weight: 9.8, air: 1.7, follow: 0.5, ride: 0.8, bend: 0.36, loose: 1.1, radius: 0.014 };
const STILL = new THREE.Vector3();

/** A head with a tail of six strands behind it, 60 cm long. */
function tailed() {
  const body = new THREE.Group();
  const head = new THREE.Group();
  head.position.y = 1.6;
  body.add(head);
  const strands = new Strands();
  const ball = { from: head, to: head, radius: 0.1 };
  const tails = [0, 1, 2, 3, 4, 5].map((k) => {
    const bones = Array.from({ length: 6 }, (_, j) => new THREE.Bone().translateY(j ? -0.1 : 0.05).translateX(j ? 0 : (k - 2.5) * 0.01).translateZ(j ? 0 : -0.13));
    bones.reduce((above: THREE.Object3D, bone) => (above.add(bone), bone), head);
    strands.add('tail', bones, LOOK, [ball]);
    return bones;
  });
  const step = (dt = 1 / 60) => {
    body.updateMatrixWorld(true);
    strands.update(dt, body, STILL, 0);
    body.updateMatrixWorld(true);
  };
  const end = (k: number) => body.worldToLocal(tails[k][5].localToWorld(new THREE.Vector3(0, -0.1, 0)));
  for (let k = 0; k < 120; k++) step();
  return { body, head, tails, step, end };
}

describe('hair, strand by strand', () => {
  it('hangs still', () => {
    const { step, end } = tailed();
    const before = end(2);
    for (let k = 0; k < 60; k++) step();
    expect(end(2).distanceTo(before)).toBeLessThan(0.003);
    expect(end(2).y).toBeLessThan(1.1);
  });

  it('parts as they run and turn, each strand a little otherwise, and keeps together', () => {
    const { body, step, end } = tailed();
    let widest = 0;
    let behind = 0;
    const rest = end(0).distanceTo(end(5));
    for (let k = 0; k < 180; k++) {
      body.position.z += 3.6 / 60;
      if (k > 90 && k < 110) body.rotation.y += 0.1;
      step();
      if (k === 90) behind = end(2).z;
      for (let a = 0; a < 6; a++) for (let b = 0; b < a; b++) widest = Math.max(widest, end(a).distanceTo(end(b)));
    }
    expect(widest).toBeGreaterThan(rest * 1.6);
    expect(widest).toBeLessThan(0.4);
    expect(behind).toBeLessThan(-0.2);
  });

  it('is not thrown about by the bobbing of a run', () => {
    const { body, head, step, end } = tailed();
    const heights: number[] = [];
    for (let k = 0; k < 240; k++) {
      body.position.z += 3.6 / 60;
      head.position.y = 1.6 + 0.035 * Math.sin((k / 60) * 3 * Math.PI * 2);
      step();
      if (k > 120) heights.push(end(2).y);
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.22);
  });

  it('is calm again soon after a stop, and never in the head', () => {
    const { body, step, end, tails } = tailed();
    for (let k = 0; k < 120; k++) {
      body.position.z -= 3.6 / 60;
      step();
      for (const bones of tails) for (const bone of bones.slice(2)) expect(body.worldToLocal(bone.getWorldPosition(new THREE.Vector3())).distanceTo(new THREE.Vector3(0, 1.6, 0))).toBeGreaterThan(0.1);
    }
    for (let k = 0; k < 90; k++) step();
    const last = end(2);
    for (let k = 0; k < 30; k++) step();
    expect(end(2).distanceTo(last)).toBeLessThan(0.08);
  });

  it('does the same at 30 frames a second as at 144', () => {
    const after = (fps: number) => {
      const { body, step, end } = tailed();
      for (let k = 0; k < fps * 1.5; k++) {
        body.position.z += 3.6 / fps;
        step(1 / fps);
      }
      return end(3);
    };
    expect(after(30).distanceTo(after(144))).toBeLessThan(0.08);
  });
});
