import * as THREE from 'three';
import type { SceneFactory } from '../features/scene3d/Scene3D';
import { makeAtmosphere } from '../features/world/city/atmosphere';
import type { Hour } from '../features/world/city/atmosphere';
import { makeHero } from '../features/world/hero/hero';
import type { Motion } from '../features/world/hero/hero';

/**
 * Development only: the main character on their own under the city's sky, to
 * look at from any side in any motion (sceneLab.set({ ... })). They stay in
 * place; the ground goes by under them, so a foot that slides is seen.
 */
export interface HeroLabParams extends Partial<Motion> {
  hour: Hour;
  accent: string;
  /** Where the camera is: round them (0 in front), up, how far, and how high it looks. */
  yaw: number;
  pitch: number;
  distance: number;
  height: number;
}

export const HERO_LAB: HeroLabParams = { hour: 'day', accent: '#ff4f8f', yaw: 0.5, pitch: 0.05, distance: 4.2, height: 0.95 };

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
  const hero = await makeHero(stage, initial.accent);
  scene.add(hero.root);
  let gone = 0;
  let height = 0;
  stage.onFrame((t, dt) => {
    shared.time.value = t;
    const motion: Motion = { speed: 0, turning: 0, airborne: false, rising: 0, look: 0, ...params };
    gone += motion.speed * dt;
    // The body goes on; the camera and the ground go along.
    height += ((motion.airborne ? 0.6 : 0) - height) * Math.min(1, dt * 8);
    hero.root.position.set(0, height - (motion.sitting ? 0.42 : 0), gone);
    hero.update(t, dt, motion);
    floor.position.z = gone - (gone % 1);
    const { yaw, pitch, distance } = params;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * distance, params.height + Math.sin(pitch) * distance, gone + Math.cos(yaw) * Math.cos(pitch) * distance);
    camera.lookAt(0, params.height, gone);
    atmosphere.update(dt, hero.root.position);
  });
  return {
    update(next) {
      if (next.hour !== params.hour) atmosphere.set(next.hour);
      params = next;
    },
    dispose: () => atmosphere.dispose(),
  };
};
