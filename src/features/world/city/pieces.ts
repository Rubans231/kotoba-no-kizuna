import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Stage } from '../../scene3d/engine/stage';

/** The city's kit (public/world/city.glb, scripts/blender/world_city.py), and drawing many of a piece at once. */

export type Pieces = Map<string, { geometry: THREE.BufferGeometry; role: string }[]>;

export async function loadPieces(stage: Stage): Promise<Pieces> {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}world/city.glb`);
  gltf.scene.updateMatrixWorld(true);
  const pieces: Pieces = new Map();
  gltf.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    // A piece with several roles comes as a group of meshes, named after it.
    const owner = mesh.parent && mesh.parent !== gltf.scene ? mesh.parent : mesh;
    const parts = pieces.get(owner.name) ?? [];
    parts.push({ geometry: stage.track(mesh.geometry.applyMatrix4(mesh.matrixWorld)), role: (mesh.material as THREE.Material).name });
    pieces.set(owner.name, parts);
  });
  return pieces;
}

/** What follows the time of day: shared by every material that needs it. */
export interface Shared {
  time: { value: number };
  /** 0 by day, 1 at night. */
  night: { value: number };
}

export interface Materials {
  of(role: string): THREE.Material;
  setNight(night: number): void;
}

/** How each role of the kit is drawn, in this city's colours. */
export function makeMaterials(accent: string): Materials {
  const made = new Map<string, THREE.Material>();
  /** What lights up, and how much by day and by night. */
  const lit: { material: THREE.MeshStandardMaterial; day: number; night: number }[] = [];
  const glowing = (colour: string, day: number, night: number) => {
    const material = new THREE.MeshStandardMaterial({ color: '#1a1c22', emissive: colour, emissiveIntensity: day, roughness: 0.4 });
    lit.push({ material, day, night });
    return material;
  };
  const plain = (color: string, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const create = (role: string): THREE.Material => {
    switch (role) {
      case 'neon': return glowing(accent, 0.9, 3.2);
      case 'screen': return glowing('#9fdcff', 0.5, 1.3);
      case 'lamp': return glowing('#ffdcaa', 0.1, 4);
      case 'headlight': return glowing('#fff0cc', 0.4, 4);
      case 'taillight': return glowing('#ff2a30', 0.6, 2.6);
      case 'beacon': return glowing('#ff4040', 1, 4);
      case 'green': return glowing('#3dff9a', 1.2, 2);
      case 'amber': return glowing('#ffc040', 0.3, 0.6);
      case 'red': return glowing('#ff4040', 1.2, 2);
      case 'paint': return plain('#ffffff', 0.22, 0.45);
      case 'glass': return plain('#36556b', 0.08, 0.75);
      // A vehicle's windows: whoever drives and rides is seen through them.
      case 'windscreen': return new THREE.MeshStandardMaterial({ color: '#5a7d94', roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.38, depthWrite: false });
      case 'metal': return plain('#a3acb4', 0.3, 0.75);
      case 'dark': return plain('#24272d', 0.5, 0.2);
      case 'white': return plain('#e9ebec', 0.4);
      case 'concrete': return plain('#b9b6ae', 0.75);
      case 'stone': return plain('#aaa397', 0.85);
      case 'roof': return plain('#666a70', 0.9);
      case 'wood': return plain('#96694a', 0.75);
      case 'bark': return plain('#5e4535', 0.9);
      case 'leaf': return plain('#6a9a5e', 0.9);
      case 'accent': return plain(accent, 0.45);
      case 'water': return plain('#4fa6b8', 0.05, 0.3);
      case 'skin': return plain('#e6bfa6', 0.8);
      // Coloured per one: canopies, clothes, hair.
      default: return plain('#ffffff', 0.85);
    }
  };
  return {
    of(role) {
      let material = made.get(role);
      if (!material) {
        material = create(role);
        material.name = role;
        made.set(role, material);
      }
      return material;
    },
    setNight(night) {
      for (const { material, day, night: dark } of lit) material.emissiveIntensity = day + (dark - day) * night;
    },
  };
}

/** Roles whose colour is each one's own. */
const COLOURED = new Set(['paint', 'canopy', 'cloth', 'trousers', 'walkerhair', 'skin']);

/** So many of one piece: a draw per role, however many there are. */
export class Many {
  private readonly meshes: { mesh: THREE.InstancedMesh; role: string }[] = [];

  constructor(scene: THREE.Scene, pieces: Pieces, materials: Materials, piece: string, count: number, options: { moving?: boolean; shadow?: boolean } = {}) {
    const { moving = false, shadow = true } = options;
    for (const { geometry, role } of count ? (pieces.get(piece) ?? []) : []) {
      const mesh = new THREE.InstancedMesh(geometry, materials.of(role), count);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      if (moving) {
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        // Its bounds would be those of where they started.
        mesh.frustumCulled = false;
      }
      scene.add(mesh);
      this.meshes.push({ mesh, role });
    }
  }

  set(index: number, matrix: THREE.Matrix4): void {
    for (const { mesh } of this.meshes) mesh.setMatrixAt(index, matrix);
  }

  /** The colour of the roles that have one per instance; `role`: only that one's. Skin's multiplies its own. */
  colour(index: number, colour: THREE.Color, role?: string): void {
    for (const part of this.meshes) {
      if (!COLOURED.has(part.role) || (role && part.role !== role)) continue;
      part.mesh.setColorAt(index, colour);
      // Changed after the first draw too (someone new in a seat).
      if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Drawn at all (a draw per role), or not. */
  show(on: boolean): void {
    for (const { mesh } of this.meshes) mesh.visible = on;
  }

  /** Once they are all placed, or have all moved. */
  done(): void {
    for (const { mesh } of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }
}

const quaternion = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const position = new THREE.Vector3();
const size = new THREE.Vector3();

/** Writes where one stands into `out`: turned about y, swung about x, sized. */
export function placed(out: THREE.Matrix4, x: number, y: number, z: number, turn = 0, scale: number | [number, number, number] = 1, swing = 0): THREE.Matrix4 {
  euler.set(swing, turn, 0);
  if (typeof scale === 'number') size.setScalar(scale);
  else size.set(...scale);
  return out.compose(position.set(x, y, z), quaternion.setFromEuler(euler), size);
}
