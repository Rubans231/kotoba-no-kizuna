import * as THREE from 'three';
import type { SceneFactory } from '../features/scene3d/Scene3D';
import { makeAtmosphere } from '../features/world/city/atmosphere';
import type { Hour } from '../features/world/city/atmosphere';
import { SEAT_AHEAD, SEAT_DROP, makeFigure } from '../features/world/cast/figure';
import { FACING, move } from '../features/world/cast/locomotion';
import type { CastName } from '../features/world/cast/model';
import type { Motion } from '../features/world/cast/figure';

/**
 * Development only: the main character, or a companion (?who=rin_slang), on their own under the city's sky, to
 * look at from any side in any motion (sceneLab.set({ ... })). The camera goes
 * along with them; the tiles of the ground show a foot that slides.
 */
export interface HeroLabParams extends Partial<Motion> {
  who: CastName;
  hour: Hour;
  accent: string;
  /** How fast they want to go: they pick it up and brake to it as in the game (instead of `speed` at once). */
  wanted: number;
  /** The way they go, radians. */
  way: number;
  /** Where the camera is: round them (0 in front), up, how far, and how high it looks. */
  yaw: number;
  pitch: number;
  distance: number;
  height: number;
}

/** `window.heroLab`. */
interface HeroLab {
  /** Where a bone is, from under the body: to its left, up, ahead. For measuring a motion. */
  bone(name: string): number[] | undefined;
  /** Shows or hides what is drawn in a material ('hair'): to see the head under it. */
  show(part: string, shown: boolean): void;
  /** Goes on for so many frames without drawing them, for screenshots where drawing is slow; `each`: after every one. */
  run(frames: number, dt?: number, each?: (frame: number) => void): void;
}

export const HERO_LAB: HeroLabParams = { who: 'hero', wanted: 0, way: 0, hour: 'day', accent: '#ff4f8f', yaw: 0.5, pitch: 0.05, distance: 4.2, height: 0.95 };

export const heroScene: SceneFactory<HeroLabParams> = async (stage, initial) => {
  let params = initial;
  const { scene, camera } = stage;
  camera.fov = 32;
  camera.near = 0.05;
  camera.far = 2600;
  camera.updateProjectionMatrix();
  const shared = { time: { value: 0 }, night: { value: 0 } };
  const atmosphere = makeAtmosphere(stage, shared, initial.hour, () => undefined);
  const tiles = document.createElement('canvas');
  tiles.width = tiles.height = 64;
  const pen = tiles.getContext('2d') as CanvasRenderingContext2D;
  pen.fillStyle = '#b9b6ae';
  pen.fillRect(0, 0, 64, 64);
  pen.fillStyle = '#a5a29b';
  pen.fillRect(0, 0, 64, 2);
  pen.fillRect(0, 0, 2, 64);
  const map = stage.track(new THREE.CanvasTexture(tiles));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(200, 200);
  map.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 0.9 }));
  floor.receiveShadow = true;
  scene.add(floor);
  const hero = await makeFigure(stage, initial.who, initial.accent);
  scene.add(hero.root);
  // The city's bench (scripts/blender/world_city.py), for when they sit.
  const bench = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.8 });
  for (const [w, h, d, y, z] of [[1.9, 0.06, 0.41, 0.48, 0], [1.9, 0.11, 0.06, 0.705, -0.26], [1.9, 0.11, 0.06, 0.875, -0.26]]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood);
    slat.position.set(0, y, z);
    bench.add(slat);
  }
  bench.visible = false;
  scene.add(bench);
  const lab: HeroLab = {
    bone: (name: string) => {
      const bone = hero.root.getObjectByName(name);
      return bone && hero.root.worldToLocal(bone.getWorldPosition(new THREE.Vector3())).toArray();
    },
    show: (part: string, shown: boolean) =>
      hero.root.traverse((o) => {
        const name = ((o as THREE.Mesh).material as THREE.Material | undefined)?.name;
        if (name?.startsWith(`figure-${part}-`)) o.visible = shown;
      }),
    run: () => undefined,
  };
  (window as { heroLab?: HeroLab }).heroLab = lab;
  let velocity = { x: 0, z: 0 };
  let height = 0;
  let sat = 0;
  const at = hero.root.position;
  const frame = (t: number, dt: number) => {
    shared.time.value = t;
    velocity = move(velocity, { x: Math.sin(params.way) * params.wanted, z: Math.cos(params.way) * params.wanted }, dt);
    const speed = Math.hypot(velocity.x, velocity.z);
    const before = hero.root.rotation.y;
    if (speed > 0.1) hero.root.rotation.y += Math.atan2(Math.sin(params.way - before), Math.cos(params.way - before)) * (1 - Math.exp(-FACING * dt));
    const motion: Motion = { turning: dt > 0 ? (hero.root.rotation.y - before) / dt : 0, airborne: false, rising: 0, look: 0, ...params, speed };
    height += ((motion.airborne ? 0.6 : 0) - height) * Math.min(1, dt * 8);
    // As in the game (city/cityScene.ts): down onto it as the body folds.
    sat += (Number(motion.sitting ?? false) - sat) * (1 - Math.exp(-6 * dt));
    at.set(at.x + velocity.x * dt, height - sat * SEAT_DROP, at.z + velocity.z * dt);
    bench.visible = motion.sitting ?? false;
    bench.position.set(at.x - Math.sin(hero.root.rotation.y) * SEAT_AHEAD, 0, at.z - Math.cos(hero.root.rotation.y) * SEAT_AHEAD);
    bench.rotation.y = hero.root.rotation.y;
    hero.update(t, dt, motion);
    // The camera goes along; the ground goes by under them.
    floor.position.set(Math.round(at.x), 0, Math.round(at.z));
    const { yaw, pitch, distance } = params;
    camera.position.set(at.x + Math.sin(yaw) * Math.cos(pitch) * distance, params.height + Math.sin(pitch) * distance, at.z + Math.cos(yaw) * Math.cos(pitch) * distance);
    camera.lookAt(at.x, params.height, at.z);
    atmosphere.update(dt, at);
  };
  // Run on without drawing: its own clock is that much ahead.
  let skipped = 0;
  lab.run = (frames, dt = 1 / 60, each) => {
    for (let k = 0; k < frames; k++) {
      skipped += dt;
      frame(last + skipped, dt);
      each?.(k);
    }
  };
  let last = 0;
  stage.onFrame((t, dt) => {
    last = t;
    frame(t + skipped, dt);
  });
  return {
    update(next) {
      if (next.hour !== params.hour) atmosphere.set(next.hour);
      params = next;
    },
    dispose: () => atmosphere.dispose(),
  };
};
