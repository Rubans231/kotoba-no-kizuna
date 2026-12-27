import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { makeFigure } from './figure';
import type { Figure } from './figure';
import { hasModel } from './model';

/**
 * A companion in the world: as her own model if she has one (src/data/cast.json),
 * else as her picture. The scene moves `root` about; she walks there on her own
 * feet, turns to you when you are near, and waves when you come. Her model is
 * only fetched once the camera is near enough to see her.
 */

export interface Standing {
  readonly root: THREE.Object3D;
  /** `sideways`: how fast she moves across the view, for a picture. */
  update(t: number, dt: number, camera: THREE.Camera, sideways?: number): void;
}
export interface CompanionInWorld extends Standing {
  remove(): void;
}

/** Fetched from here, drawn to there, and moving (not only standing) this near, m. */
const FETCHED = 70;
const SEEN = 95;
const ALIVE = 45;
/** She turns to you when you are this near, and waves when you come, m. */
const NOTICES = 6;
const WAVE_S = 1.9;

export function companionInWorld(stage: Stage, who: { characterId: string; sprite: string | null }, accent: string, picture: (sprite: string) => Standing, player: () => THREE.Vector3): CompanionInWorld | null {
  const { scene } = stage;
  if (!hasModel(who.characterId)) {
    if (!who.sprite) return null;
    const card = picture(who.sprite);
    scene.add(card.root);
    return { root: card.root, update: (t, dt, camera, sideways) => card.update(t, dt, camera, sideways), remove: () => scene.remove(card.root) };
  }
  const { characterId } = who;
  const root = new THREE.Group();
  scene.add(root);
  let figure: Figure | null = null;
  let asked = false;
  let gone = false;
  const was = new THREE.Vector3(NaN, 0, 0);
  let speed = 0;
  let facing = 0;
  let waved = -10;
  let met = false;
  const fetch = () => {
    asked = true;
    makeFigure(stage, characterId, accent).then(
      (made) => {
        if (gone) return;
        figure = made;
        scene.add(made.root);
      },
      (error: unknown) => console.error(`${characterId} couldn't be brought into the world`, error),
    );
  };
  return {
    root,
    update(t, dt, camera) {
      const far = camera.position.distanceTo(root.position);
      if (!asked && far < FETCHED) fetch();
      if (!figure) return;
      figure.root.visible = root.visible && far < SEEN;
      if (!figure.root.visible) return;
      const { position } = root;
      const moved = Number.isNaN(was.x) ? 0 : Math.hypot(position.x - was.x, position.z - was.z);
      // Brought along when you travel: not run there.
      const jumped = moved > 1.5;
      speed += ((dt > 0 && !jumped ? moved / dt : 0) - speed) * (1 - Math.exp(-10 * dt));
      const you = player();
      const to = Math.atan2(you.x - position.x, you.z - position.z);
      const near = Math.hypot(you.x - position.x, you.z - position.z);
      const way = speed > 0.5 && moved > 0.001 ? Math.atan2(position.x - was.x, position.z - was.z) : near < NOTICES ? to : facing;
      const turn = Math.atan2(Math.sin(way - facing), Math.cos(way - facing));
      // Walking she turns at once; standing, only once you are well to her side, and then steps round.
      const turns = speed > 0.5 ? 9 : Math.abs(turn) > 0.7 ? 3.2 : 0;
      const before = facing;
      facing += turn * (1 - Math.exp(-turns * dt));
      was.copy(position);
      if (near < NOTICES && !met && speed < 0.5) waved = t;
      met = near < NOTICES * 1.6 && (met || near < NOTICES);
      figure.root.position.copy(position);
      figure.root.rotation.y = facing;
      if (far > ALIVE && figure.root.userData.posed) return;
      figure.root.userData.posed = true;
      const look = near < NOTICES * 1.4 ? Math.atan2(Math.sin(to - facing), Math.cos(to - facing)) : 0;
      figure.update(t, dt, { speed: speed < 0.12 ? 0 : speed, turning: dt > 0 ? (facing - before) / dt : 0, airborne: false, rising: 0, look, wave: t - waved < WAVE_S ? (t - waved) / WAVE_S : 0 });
    },
    remove() {
      gone = true;
      scene.remove(root);
      if (figure) scene.remove(figure.root);
    },
  };
}
