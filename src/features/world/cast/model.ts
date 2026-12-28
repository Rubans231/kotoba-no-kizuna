import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Stage } from '../../scene3d/engine/stage';
import cast from '../../../data/cast.json';
import { PARTS, makeFigureMaterials } from './material';
import type { Expression, Part } from './material';

/**
 * The main character's and the companions' meshes and bones (public/world/cast/,
 * made by scripts/blender/world_character.py), in their materials and ink.
 */

/** Who has a model. */
export type CastName = keyof typeof cast;
export const hasModel = (name: string): name is CastName => name in cast;

export interface Bone {
  object: THREE.Bone;
  /** As modelled: a pose is a turn from there. */
  place: THREE.Vector3;
  turn: THREE.Quaternion;
}

export interface Model {
  readonly root: THREE.Group;
  bone(name: string): Bone;
  has(name: string): boolean;
  /** What hangs and swings: the bones of each chain, from the first to the last. */
  readonly chains: { name: string; bones: THREE.Bone[] }[];
  /** What is soft of them: each a bone, and the one on it. */
  readonly soft: string[];
  express(expression: Expression): void;
  /** How much of them is drawn, 0 to 1. */
  show(share: number): void;
}

export async function loadModel(stage: Stage, name: CastName, accent: string): Promise<Model> {
  const at = (file: string) => `${import.meta.env.BASE_URL}world/cast/${name}/${file}`;
  const look = cast[name];
  const [gltf, face, cloth, kinds] = await Promise.all([new GLTFLoader().loadAsync(at('model.glb')), ...['face.png', 'cloth.png', 'kinds.png'].map((file) => stage.loadTexture(at(file)))]);
  for (const texture of [face, cloth, kinds]) {
    // As glTF has them: the first row is the top.
    texture.flipY = false;
    texture.anisotropy = Math.min(8, stage.renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
  }
  // Not colours, but how much of each.
  kinds.colorSpace = THREE.NoColorSpace;

  const materials = makeFigureMaterials({ face, cloth, kinds }, look, accent);
  const bones = new Map<string, Bone>();
  const meshes: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse((object) => {
    if ((object as THREE.Bone).isBone) bones.set(object.name, { object: object as THREE.Bone, place: object.position.clone(), turn: object.quaternion.clone() });
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(object as THREE.SkinnedMesh);
  });
  for (const mesh of meshes) {
    const loaded = mesh.material as THREE.Material;
    const part = PARTS.find((p) => p === loaded.name) as Part;
    loaded.dispose();
    // Not the colour of anything (material.ts): three would multiply by it.
    mesh.geometry.setAttribute('paint', mesh.geometry.getAttribute('color'));
    mesh.geometry.deleteAttribute('color');
    mesh.material = materials.surface(part);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const again = (material: THREE.Material) => {
      const copy = new THREE.SkinnedMesh(mesh.geometry, material);
      copy.bind(mesh.skeleton, mesh.bindMatrix);
      copy.frustumCulled = false;
      mesh.parent?.add(copy);
      return copy;
    };
    // The lashes are lines themselves.
    if (part !== 'lash') again(materials.ink(part));
    // The lashes over the eyes.
    if (part === 'face' || part === 'lash') again(materials.through(part)).renderOrder = part === 'lash' ? 1 : 0;
  }
  const root = new THREE.Group();
  root.add(gltf.scene);
  return {
    root,
    bone(called) {
      const bone = bones.get(called);
      if (!bone) throw new Error(`${name} has no bone ${called}`);
      return bone;
    },
    has: (called) => bones.has(called),
    chains: look.chains.map((chain) => {
      const joints: THREE.Bone[] = [];
      for (let k = 0; bones.has(`${chain}${k}`); k++) joints.push((bones.get(`${chain}${k}`) as Bone).object);
      return { name: chain, bones: joints };
    }),
    soft: look.soft,
    express: (expression) => materials.express(expression),
    show: (share) => {
      materials.show(share);
      gltf.scene.visible = share > 0.01;
    },
  };
}
