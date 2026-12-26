import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { random } from '../../../lib/world/random';
import { RAIL, RAIL_LENGTH, SIZE, railAt } from '../../../lib/world/city/plan';
import type { CityPlan } from '../../../lib/world/city/plan';
import { STYLES } from '../../../lib/world/city/styles';
import { carAt, makeTraffic, stepTraffic } from '../../../lib/world/city/traffic';
import type { Car, CarKind } from '../../../lib/world/city/traffic';
import { Many, placed } from './pieces';
import type { Materials, Pieces, Shared } from './pieces';
import { lightPools } from './streets';

/** What moves: traffic with headlights, trains, drones, and what drifts in the air. The people are ./people.ts. */

const PAINT = ['#e9ecef', '#20242b', '#9aa3ab', '#b8333f', '#2f5fa8', '#e3b04b', '#3f8f86', '#59616b', '#f4f4f2', '#7a4fa0'];
const WAGONS = 5;

export interface Life {
  /** The traffic's cars (traffic.ts), for who is in them (riders.ts) and the cab to keep its distance. */
  cars: readonly Car[];
  setNight(night: number): void;
  /** `onRoad`: people the cars stop for, beside the player and the companion. */
  update(t: number, dt: number, player: THREE.Vector3, companion: { x: number; z: number } | null, onRoad: readonly { x: number; z: number }[], onHit?: (speed: number) => void): void;
}

export function addLife(stage: Stage, plan: CityPlan, pieces: Pieces, materials: Materials, shared: Shared, density: number): Life {
  const { scene } = stage;
  const style = STYLES[plan.style];
  const next = random(plan.seed ^ 0x2c1b3c6d);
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
    cars: lanes.flat(),
    setNight(night) {
      beam.opacity = Math.max(0, night - 0.2) * 0.3;
    },
    update(t, dt, player, companion, onRoad, onHit) {
      watched.length = 0;
      watched.push(player, ...onRoad);
      if (companion) watched.push(companion);
      stepTraffic(lanes, t, dt, watched, onHit);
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
