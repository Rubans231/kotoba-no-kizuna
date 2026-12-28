import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Cloth } from './cloth';
import type { ClothLook } from './cloth';

const LOOK: ClothLook = { stiff: [320, 118], drag: 3.8, weight: 10, air: 1.5, follow: 0.62, ride: 0.8, open: 0.026, thigh: [0.1, 0.075] };
const STILL = new THREE.Vector3();
const COLUMNS = 16;
const JOINTS = 4;

/** Hips a metre up with two legs, and a skirt of 30 cm round them. */
function dressed() {
  const body = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 1;
  body.add(hips);
  const legs = [0.09, -0.09].map((x) => {
    const leg = new THREE.Group();
    leg.position.set(x, -0.03, 0);
    const knee = new THREE.Group();
    knee.position.y = -0.42;
    const foot = new THREE.Group();
    foot.position.y = -0.4;
    hips.add(leg);
    leg.add(knee);
    knee.add(foot);
    return [leg, knee, foot];
  });
  const columns = Array.from({ length: COLUMNS }, (_, c) => {
    const a = (c / COLUMNS) * Math.PI * 2;
    const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    return Array.from({ length: JOINTS }, (_, j) => new THREE.Bone().translateX(out.x * (j ? 0.025 : 0.13)).translateZ(out.z * (j ? 0.025 : 0.13)).translateY(j ? -0.075 : 0.05));
  });
  for (const bones of columns) bones.reduce((above: THREE.Object3D, bone) => (above.add(bone), bone), hips);
  const cloth = new Cloth(columns, hips, legs, LOOK);
  const step = (dt = 1 / 60, lap = 0) => {
    body.updateMatrixWorld(true);
    cloth.update(dt, body, STILL, 0, lap, 0.5);
    body.updateMatrixWorld(true);
  };
  for (let k = 0; k < 180; k++) step();
  /** Where its lowest bone of a column is, from the hips. */
  const hem = (c: number) => hips.worldToLocal(columns[c][JOINTS - 1].getWorldPosition(new THREE.Vector3()));
  return { body, hips, legs, cloth, step, hem };
}

describe('a skirt', () => {
  it('hangs still, all the way round the same', () => {
    const { hem, step } = dressed();
    const before = hem(0);
    for (let k = 0; k < 60; k++) step();
    expect(hem(0).distanceTo(before)).toBeLessThan(0.002);
    const wide = Array.from({ length: COLUMNS }, (_, c) => Math.hypot(hem(c).x, hem(c).z));
    expect(Math.max(...wide) - Math.min(...wide)).toBeLessThan(0.06);
  });

  it('moves from the waist down, the more the lower, and swings on after the hips stop', () => {
    const { hips, cloth, step } = dressed();
    const points = cloth.points();
    const rest = points[4].map((p) => p.x - hips.position.x);
    const most = rest.map(() => 0);
    for (let k = 0; k < 40; k++) {
      if (k < 8) hips.position.x += 0.02;
      step();
      points[4].forEach((p, j) => (most[j] = Math.max(most[j], Math.abs(p.x - hips.position.x - rest[j]))));
    }
    expect(most[1]).toBeGreaterThan(0.002);
    for (let j = 2; j < most.length; j++) expect(most[j]).toBeGreaterThan(most[j - 1]);
    expect(most.at(-1)).toBeGreaterThan(0.03);
  });

  it('swirls as the body spins, and comes to rest', () => {
    const { body, step, hem } = dressed();
    const still = hem(0);
    let furthest = 0;
    for (let k = 0; k < 30; k++) {
      body.rotation.y += 0.12;
      step();
      furthest = Math.max(furthest, hem(0).distanceTo(still));
    }
    expect(furthest).toBeGreaterThan(0.03);
    for (let k = 0; k < 240; k++) step();
    expect(hem(0).distanceTo(still)).toBeLessThan(0.01);
  });

  it('never opens like a bell, bounced or spun', () => {
    const { body, hips, step, hem } = dressed();
    const wide = () => Array.from({ length: COLUMNS }, (_, c) => Math.hypot(hem(c).x, hem(c).z)).reduce((a, b) => a + b) / COLUMNS;
    const still = [wide(), hem(8).y];
    for (let k = 0; k < 120; k++) {
      hips.position.y = 1 + 0.05 * Math.sin((k / 60) * Math.PI * 2 * 3);
      if (k > 60) body.rotation.y += 0.2;
      step();
      expect(wide() - still[0]).toBeLessThan(0.05);
      expect(hem(8).y - still[1]).toBeLessThan(0.08);
    }
  });

  it('is carried up by a leg that comes, without a jerk', () => {
    const { legs, step, hem } = dressed();
    let last = hem(0);
    let speed = new THREE.Vector3();
    let hardest = 0;
    for (let k = 0; k < 90; k++) {
      // Up and down again, as in a run.
      legs[0][0].rotation.x = -0.55 * (1 - Math.cos((k / 45) * Math.PI * 2));
      step();
      const now = hem(0);
      const moved = now.clone().sub(last);
      if (k > 1) hardest = Math.max(hardest, moved.clone().sub(speed).length());
      [last, speed] = [now, moved];
    }
    expect(hardest).toBeLessThan(0.03);
  });

  it('does the same at 30 frames a second as at 144', () => {
    const after = (fps: number) => {
      const { body, step, hem } = dressed();
      for (let k = 0; k < fps; k++) {
        body.position.z += 3.6 / fps;
        step(1 / fps);
      }
      return hem(8);
    };
    expect(after(30).distanceTo(after(144))).toBeLessThan(0.05);
  });

  it('is not blown about when someone is put on a seat, and lies over the lap', () => {
    const { body, hips, step, hem } = dressed();
    const before = hem(8).y;
    body.position.set(0.8, -0.42, 0.3);
    step();
    expect(Math.abs(hem(8).y - before)).toBeLessThan(0.05);
    for (let k = 0; k < 180; k++) step(1 / 60, Math.min(1, k / 30));
    // In front forward, at the sides and behind on the seat.
    expect(hem(0).z).toBeGreaterThan(0.24);
    for (const c of [4, 8, 12]) expect(hips.localToWorld(hem(c)).y).toBeGreaterThan(0.49);
  });
});
