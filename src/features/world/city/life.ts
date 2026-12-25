import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { random } from '../../../lib/world/random';
import { BLOCK, KERB, RAIL, RAIL_LENGTH, SIZE, railAt } from '../../../lib/world/city/plan';
import type { CityPlan } from '../../../lib/world/city/plan';
import { STYLES } from '../../../lib/world/city/styles';
import { carAt, makeTraffic, stepTraffic } from '../../../lib/world/city/traffic';
import type { Car, CarKind } from '../../../lib/world/city/traffic';
import { Many, placed } from './pieces';
import type { Materials, Pieces, Shared } from './pieces';
import { lightPools } from './streets';

/** What moves: traffic with headlights, a crowd on the pavements, trains, drones, and what drifts in the air. */

const PAINT = ['#e9ecef', '#20242b', '#9aa3ab', '#b8333f', '#2f5fa8', '#e3b04b', '#3f8f86', '#59616b', '#f4f4f2', '#7a4fa0'];
const CLOTHES = ['#3f5f8f', '#d9cdbb', '#2c2f36', '#b8555f', '#5f8f7a', '#e0b85a', '#8a7fb0', '#f0eee8', '#7c5a48'];
const TROUSERS = ['#23272f', '#3b4a66', '#6a6259', '#b5ab98'];
const HAIR = ['#1d1b1e', '#3b2a22', '#6b4a34', '#a9794c', '#232838'];

/** On a crowd's side of the pavement: between the street furniture and the shops. */
const PATH = BLOCK / 2 - 3.3;
const CROWD = 190;
const WAGONS = 5;

export interface Life {
  setNight(night: number): void;
  /** The passer-by nearest (x, z) within `within` m, if any: their number and where they stand. */
  nearestWalker(x: number, z: number, within: number): { index: number; x: number; z: number } | null;
  /** Stops a passer-by for `seconds`, turned to the player: talked to. */
  hold(index: number, seconds: number): void;
  update(t: number, dt: number, player: THREE.Vector3, companion: { x: number; z: number } | null): void;
}

export function addLife(stage: Stage, plan: CityPlan, pieces: Pieces, materials: Materials, shared: Shared, density: number): Life {
  const { scene } = stage;
  const style = STYLES[plan.style];
  const next = random(plan.seed ^ 0x2c1b3c6d);
  const one = <T,>(items: readonly T[]) => items[Math.floor(next() * items.length)];
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();

  // --- Cars. ---
  const lanes = makeTraffic(plan.seed, density);
  const byKind = new Map<CarKind, Car[]>();
  for (const car of lanes.flat()) {
    const list = byKind.get(car.kind);
    if (list) list.push(car);
    else byKind.set(car.kind, [car]);
  }
  const fleets = [...byKind].map(([kind, cars]) => {
    const many = new Many(scene, pieces, materials, kind, cars.length, { moving: true });
    cars.forEach((car, i) => many.colour(i, colour.set(PAINT[car.colour % PAINT.length])));
    return { many, cars };
  });
  const beams = lightPools(stage, lanes.flat().length);
  const beam = beams.material as THREE.MeshBasicMaterial;
  beam.color.set('#ffeccc');

  // --- The crowd: round and round their blocks. ---
  const round = PATH * 8;
  const crowd = Array.from({ length: Math.round(CROWD * density) }, () => ({
    block: one(plan.blocks), along: next() * round, speed: (0.9 + next() * 0.8) * (next() < 0.5 ? 1 : -1), off: (next() - 0.5) * 1.2, size: 0.9 + next() * 0.17, phase: next() * 6,
  }));
  // Where each of them is now, and until when they stand talking.
  const walkerX = new Float32Array(crowd.length);
  const walkerZ = new Float32Array(crowd.length);
  const heldUntil = new Float32Array(crowd.length);
  let clock = 0;
  const tops = new Many(scene, pieces, materials, 'walker_top', crowd.length, { moving: true });
  const legs = new Many(scene, pieces, materials, 'walker_leg', crowd.length * 2, { moving: true });
  const arms = new Many(scene, pieces, materials, 'walker_arm', crowd.length * 2, { moving: true });
  crowd.forEach((_, i) => {
    const coat = new THREE.Color(one(CLOTHES));
    tops.colour(i, coat);
    tops.colour(i, colour.set(one(HAIR)), 'walkerhair');
    colour.set(one(TROUSERS));
    for (const k of [0, 1]) {
      arms.colour(i * 2 + k, coat);
      legs.colour(i * 2 + k, colour);
    }
  });

  // --- Trains and drones. ---
  const trains = new Many(scene, pieces, materials, 'train', WAGONS * 2, { moving: true });
  const drones = Array.from({ length: Math.round(26 * density) }, () => ({ x: (next() - 0.5) * SIZE, z: (next() - 0.5) * SIZE, y: 22 + next() * 45, r: 15 + next() * 45, pace: (0.1 + next() * 0.15) * (next() < 0.5 ? 1 : -1), phase: next() * 6 }));
  const droneMeshes = new Many(scene, pieces, materials, 'drone', drones.length, { moving: true, shadow: false });

  // --- Petals, leaves, motes: round the camera, wherever it goes. ---
  const FLAKES = Math.round(700 * stage.quality.particles);
  const flakes = new Float32Array(FLAKES * 3);
  for (let i = 0; i < flakes.length; i++) flakes[i] = next();
  const air = new THREE.BufferGeometry();
  air.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
  const drift = new THREE.Points(
    air,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: shared.time, colour: { value: new THREE.Color(style.drift) }, eye: { value: stage.camera.position }, pixels: { value: stage.renderer.getPixelRatio() } },
      vertexShader: /* glsl */ `
uniform float time, pixels;
uniform vec3 eye;
varying float vSeen;
varying float vSpin;
void main() {
  vec3 box = vec3(50.0, 22.0, 50.0);
  vec3 at = position * box + vec3(time * 1.1 + sin(time + position.y * 20.0), -time * 0.8, time * 0.4);
  at = mod(at - eye + box * 0.5, box) - box * 0.5 + eye;
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  vSeen = (1.0 - smoothstep(14.0, 25.0, -seen.z)) * smoothstep(1.0, 3.0, -seen.z);
  vSpin = time * 1.5 + position.x * 30.0;
  gl_PointSize = clamp(75.0 * pixels / -seen.z, 1.0, 14.0 * pixels);
  gl_Position = projectionMatrix * seen;
}`,
      fragmentShader: /* glsl */ `
uniform vec3 colour;
varying float vSeen;
varying float vSpin;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  p = mat2(cos(vSpin), sin(vSpin), -sin(vSpin), cos(vSpin)) * p;
  if (length(p * vec2(1.0, 2.0)) > 0.48) discard;
  gl_FragColor = vec4(colour, vSeen * 0.8);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  drift.frustumCulled = false;
  scene.add(drift);

  const watched: { x: number; z: number }[] = [];
  return {
    nearestWalker(x, z, within) {
      let best: { index: number; x: number; z: number } | null = null;
      let bestD = within * within;
      for (let i = 0; i < crowd.length; i++) {
        const d = (walkerX[i] - x) ** 2 + (walkerZ[i] - z) ** 2;
        if (d < bestD) [best, bestD] = [{ index: i, x: walkerX[i], z: walkerZ[i] }, d];
      }
      return best;
    },
    hold(index, seconds) {
      if (index >= 0 && index < crowd.length) heldUntil[index] = clock + seconds;
    },
    setNight(night) {
      beam.opacity = Math.max(0, night - 0.2) * 0.3;
    },
    update(t, dt, player, companion) {
      clock = t;
      watched.length = 0;
      watched.push(player);
      if (companion) watched.push(companion);
      stepTraffic(lanes, t, dt, watched);
      let n = 0;
      for (const { many, cars } of fleets) {
        for (let i = 0; i < cars.length; i++) {
          const { x, z, turn } = carAt(cars[i]);
          many.set(i, placed(matrix, x, 0, z, turn));
          const ahead = cars[i].length / 2 + 4;
          beams.setMatrixAt(n++, placed(matrix, x + Math.sin(turn) * ahead, 0.03, z + Math.cos(turn) * ahead, turn, [3.8, 1, 9]));
        }
        many.done();
      }
      beams.instanceMatrix.needsUpdate = true;

      crowd.forEach((who, i) => {
        const side = PATH * 2;
        const at = (who.along % round + round) % round;
        const edge = Math.floor(at / side);
        const on = at - edge * side - PATH;
        const out = PATH + who.off;
        const x = who.block.x + [on, out, -on, -out][edge];
        const z = who.block.z + [-out, on, out, -on][edge];
        // They wait for whoever stands right in front of them; talked to, they stop and turn to you.
        const dx = player.x - x;
        const dz = player.z - z;
        const talking = t < heldUntil[i];
        const turn = talking ? Math.atan2(dx, dz) : [Math.PI / 2, 0, -Math.PI / 2, Math.PI][edge] + (who.speed < 0 ? Math.PI : 0);
        const blocked = talking || (dx * dx + dz * dz < 1.4 && dx * Math.sin(turn) + dz * Math.cos(turn) > 0);
        walkerX[i] = x;
        walkerZ[i] = z;
        if (!blocked) who.along += who.speed * dt;
        const stride = blocked ? 0 : Math.sin(t * Math.abs(who.speed) * 4.6 + who.phase);
        const ground = KERB + Math.abs(stride) * 0.03;
        // Not in front of the lens.
        const lens = stage.camera.position;
        const s = (x - lens.x) ** 2 + (z - lens.z) ** 2 < 2.6 && lens.y < 3.5 ? 0.0001 : who.size;
        tops.set(i, placed(matrix, x, ground, z, turn, s));
        for (const [k, mirrored] of [[0, 1], [1, -1]] as const) {
          const [cx, sx] = [Math.cos(turn) * mirrored, -Math.sin(turn) * mirrored];
          legs.set(i * 2 + k, placed(matrix, x + cx * 0.08 * s, ground + 0.91 * s, z + sx * 0.08 * s, turn, s, stride * 0.45 * mirrored));
          arms.set(i * 2 + k, placed(matrix, x + cx * 0.215 * s, ground + 1.33 * s, z + sx * 0.215 * s, turn, s, -stride * 0.35 * mirrored));
        }
      });
      tops.done();
      legs.done();
      arms.done();

      for (let train = 0; train < 2; train++) {
        for (let wagon = 0; wagon < WAGONS; wagon++) {
          const at = railAt(t * 15 + (train * RAIL_LENGTH) / 2 - wagon * 12.6);
          trains.set(train * WAGONS + wagon, placed(matrix, at.x, RAIL.height - 0.2, at.z, at.turn));
        }
      }
      trains.done();
      drones.forEach((d, i) => {
        const a = d.phase + t * d.pace;
        droneMeshes.set(i, placed(matrix, d.x + Math.cos(a) * d.r, d.y + Math.sin(t * 1.3 + d.phase), d.z + Math.sin(a) * d.r, -a + (d.pace < 0 ? Math.PI : 0), 1.4));
      });
      droneMeshes.done();
    },
  };
}
