import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Stage } from '../../scene3d/engine/stage';

/**
 * The main character (public/world/hero.glb, built and rigged by
 * scripts/blender/world_character.py): cel-shaded with an ink outline, and
 * animated here, in code. They stand and breathe and look about, walk, run
 * leaning into turns, jump and land, blink, and look where the camera looks.
 */

export interface Motion {
  /** m/s over the ground. */
  speed: number;
  /** rad/s, positive to their left. */
  turning: number;
  airborne: boolean;
  /** m/s upwards. */
  rising: number;
  /** Where to look, from straight ahead, radians. */
  look: number;
  /** Sitting down, on a bench: legs forward, knees bent (the scene lowers the body onto the seat). */
  sitting?: boolean;
  /** A punch thrown, 0 to 1 (out and back): the right arm drives forward. */
  punch?: number;
}

export interface Character {
  readonly root: THREE.Group;
  update(t: number, dt: number, motion: Motion): void;
}

const COLOURS: Record<string, string> = {
  skin: '#fbd9c3', white: '#fdfdfd', iris: '#2b5fb4', irislight: '#63d0ee', pupil: '#141b30', line: '#252633', hair: '#2c3658', blush: '#f3b3a6',
  mouth: '#b05a5e', shirt: '#f1eee8', jacket: '#27324f', pants: '#4a4d59', shoe: '#f0f0ee', pack: '#3a3f4c',
};
/** Painted on the face: drawn without an outline, and they cast no shadow. */
const FEATURES = new Set(['white', 'iris', 'irislight', 'pupil', 'blush', 'mouth']);
const OUTLINE_M = 0.0042;
const WALKING = 4;
const RUNNING = 9.5;

/** Three tones with a short blend: cel shading. */
function ramp(): THREE.DataTexture {
  const tones = [120, 120, 128, 190, 196, 200, 250, 255];
  const texture = new THREE.DataTexture(new Uint8Array(tones.flatMap((v) => [v, v, v, 255])), tones.length, 1);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Cel-shaded, and never lost in the shade: the one you always look at. */
function toon(colour: string, gradientMap: THREE.Texture, thin: boolean): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.22, gradientMap, side: thin ? THREE.DoubleSide : THREE.FrontSide });
}

function inkMaterial(): THREE.MeshBasicMaterial {
  const ink = new THREE.MeshBasicMaterial({ color: '#1b1724', side: THREE.BackSide });
  ink.onBeforeCompile = (shader) => {
    // Pushed out along the normal before the bones move it.
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normalize(normal) * ${OUTLINE_M};`);
  };
  ink.customProgramCacheKey = () => 'hero-ink';
  return ink;
}

export async function loadCharacter(stage: Stage, accent: string): Promise<Character> {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}world/hero.glb`);
  const gradientMap = stage.track(ramp());
  const ink = inkMaterial();
  const bones = new Map<string, { bone: THREE.Object3D; y: number }>();
  const parts: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse((object) => {
    if ((object as THREE.Bone).isBone) bones.set(object.name, { bone: object, y: object.position.y });
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) parts.push(object as THREE.SkinnedMesh);
  });
  for (const mesh of parts) {
    const loaded = mesh.material as THREE.Material;
    const role = loaded.name;
    loaded.dispose();
    mesh.material =
      role === 'glow'
        ? new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(1.6) })
        : role === 'white' || role === 'irislight'
          ? new THREE.MeshBasicMaterial({ color: COLOURS[role] })
          : toon(role === 'trim' ? accent : (COLOURS[role] ?? '#ff00ff'), gradientMap, role === 'jacket' || role === 'trim');
    mesh.frustumCulled = false;
    mesh.castShadow = !FEATURES.has(role);
    if (FEATURES.has(role) || role === 'glow' || role === 'line') continue;
    const outline = new THREE.SkinnedMesh(mesh.geometry, ink);
    outline.bind(mesh.skeleton, mesh.bindMatrix);
    outline.position.copy(mesh.position);
    outline.quaternion.copy(mesh.quaternion);
    outline.scale.copy(mesh.scale);
    outline.frustumCulled = false;
    mesh.parent?.add(outline);
  }
  const root = new THREE.Group();
  const leaning = new THREE.Group();
  leaning.add(gltf.scene);
  root.add(leaning);

  /** A joint's turn: about x a limb swings back (+) or forwards (-); the spine bends forwards with +. */
  const pose = (name: string, x = 0, y = 0, z = 0) => bones.get(name)?.bone.rotation.set(x, y, z);
  const hips = bones.get('hips');
  const { lerp, clamp, smoothstep } = THREE.MathUtils;
  let gait = 0;
  let walk = 0;
  let run = 0;
  let air = 0;
  let landing = 0;
  let wasAirborne = false;
  let lean = 0;
  let look = 0;
  let blinkIn = 2;
  let sit = 0;

  return {
    root,
    update(t, dt, { speed, turning, airborne, rising, look: wanted, sitting = false, punch = 0 }) {
      const ease = (rate: number) => 1 - Math.exp(-rate * dt);
      sit += ((sitting ? 1 : 0) - sit) * ease(7);
      walk += (smoothstep(speed, 0.1, 2.2) - walk) * ease(10);
      run += (smoothstep(speed, WALKING + 0.8, RUNNING - 1) - run) * ease(7);
      air += ((airborne ? 1 : 0) - air) * ease(airborne ? 12 : 16);
      if (wasAirborne && !airborne) landing = 1;
      wasAirborne = airborne;
      landing = Math.max(0, landing - dt * 4.5);
      const crouch = Math.sin(landing * Math.PI) * 0.5;

      gait += dt * lerp(7.2, 11.2, run) * Math.min(1.25, speed / lerp(3.6, 8.4, run) + 0.15) * Math.min(1, speed);
      const swing = Math.sin(gait);
      const breath = Math.sin(t * 1.9) * (1 - walk);
      const shift = Math.sin(t * 0.45) * (1 - walk);
      const tuck = clamp(rising / 6, -1, 1);

      if (hips) hips.bone.position.y = hips.y + walk * (Math.abs(Math.cos(gait)) * lerp(0.035, 0.075, run) - lerp(0.025, 0.05, run)) - crouch * 0.2 + breath * 0.003;
      pose('hips', run * walk * 0.1, swing * walk * lerp(0.08, 0.14, run), shift * 0.035);
      pose('spine', walk * lerp(0.04, 0.12, run) + crouch * 0.4 + air * 0.1, -swing * walk * 0.07, -shift * 0.025);
      pose('chest', breath * 0.025 + run * walk * 0.06, -swing * walk * lerp(0.1, 0.2, run), -shift * 0.02);

      for (const [side, s] of [['L', 1], ['R', -1]] as const) {
        const step = swing * s;
        const lift = Math.max(0, Math.cos(gait) * s);
        const stride = walk * (1 - air);
        const leading = s === 1 ? 1 : 0;
        pose(`leg${side}`, -step * lerp(0.52, 0.88, run) * stride - run * stride * 0.15 - air * lerp(0.15, 0.85 + tuck * 0.2, leading) - crouch * 1.2 - sit * 1.5, 0, s * (0.015 - shift * 0.03 * s + sit * 0.06));
        pose(`knee${side}`, (0.08 + lift * lerp(0.85, 1.75, run)) * stride + air * lerp(1.1, 1.3 - tuck * 0.4, leading) + crouch * 2.0 + (1 - walk) * 0.03 + sit * 1.5, 0, 0);
        pose(`foot${side}`, (step * 0.22 - lift * 0.15) * stride + air * 0.35 - crouch * 0.8, 0, 0);
        const arms = s * (0.035 + walk * 0.06 + air * 0.55 + breath * 0.012);
        // Sitting, the hands rest on the knees.
        const jab = side === 'R' ? Math.sin(Math.min(1, punch) * Math.PI) : 0;
        pose(`arm${side}`, (step * lerp(0.38, 0.95, run) * stride + (1 - walk) * 0.03 - air * 0.35 - sit * 0.35) * (1 - jab) - jab * 1.5, 0, arms);
        pose(`elbow${side}`, (-lerp(0.14, lerp(0.3, 1.5, run), walk) - Math.max(0, -step) * 0.25 * stride - air * 0.5 - sit * 0.6) * (1 - jab), 0, 0);
        pose(`hand${side}`, -0.12, 0, -s * 0.05);
      }

      look += (clamp(wanted, -1, 1) * (1 - run * 0.6) + Math.sin(t * 0.31) * 0.12 * (1 - walk) - look) * ease(4);
      pose('neck', 0.04 - run * walk * 0.1, look * 0.4, 0);
      pose('head', breath * 0.015 - crouch * 0.2, look * 0.6 + swing * walk * 0.04, shift * 0.03);
      pose('tail', 0.15 + walk * lerp(0.1, 0.7, run) + Math.sin(gait * 2) * walk * 0.15 + air * 0.4, 0, clamp(-turning * 0.08, -0.4, 0.4) + Math.sin(t * 1.3) * 0.04);

      blinkIn -= dt;
      if (blinkIn < -0.12) blinkIn = 1.8 + Math.random() * 3.2;
      const open = blinkIn < 0 ? 0.12 : 1;
      bones.get('eyeL')?.bone.scale.set(1, open, 1);
      bones.get('eyeR')?.bone.scale.set(1, open, 1);

      lean += (clamp(-turning * 0.035, -0.22, 0.22) * walk * (0.35 + run) - lean) * ease(6);
      leaning.rotation.z = lean;
    },
  };
}
