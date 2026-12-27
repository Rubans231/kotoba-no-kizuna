import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Stage } from '../../scene3d/engine/stage';
import { PARTS, makeHeroMaterials } from './material';
import type { Expression, Part } from './material';

/** The hero's mesh and bones (public/world/hero/, made by scripts/blender/world_character.py), in their materials and ink. */

export interface Bone {
  object: THREE.Bone;
  /** As modelled: a pose is a turn from there. */
  place: THREE.Vector3;
  turn: THREE.Quaternion;
}

export interface HeroModel {
  readonly root: THREE.Group;
  bone(name: string): Bone;
  /** The bones of a chain, from the first to the last: `coatLa` is coatLa0, coatLa1... */
  chain(name: string): THREE.Bone[];
  express(expression: Expression): void;
}

const at = (file: string) => `${import.meta.env.BASE_URL}world/hero/${file}`;

export async function loadHero(stage: Stage, accent: string): Promise<HeroModel> {
  const [gltf, face, cloth, kinds] = await Promise.all([new GLTFLoader().loadAsync(at('hero.glb')), ...['face.png', 'cloth.png', 'kinds.png'].map((file) => stage.loadTexture(at(file)))]);
  for (const texture of [face, cloth, kinds]) {
    // As glTF has them: the first row is the top.
    texture.flipY = false;
    texture.anisotropy = Math.min(8, stage.renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
  }
  // Not colours, but how much of each.
  kinds.colorSpace = THREE.NoColorSpace;

  const materials = makeHeroMaterials({ face, cloth, kinds }, accent);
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
    const ink = new THREE.SkinnedMesh(mesh.geometry, materials.ink(part));
    ink.bind(mesh.skeleton, mesh.bindMatrix);
    ink.frustumCulled = false;
    mesh.parent?.add(ink);
  }
  const root = new THREE.Group();
  root.add(gltf.scene);
  return {
    root,
    bone(name) {
      const bone = bones.get(name);
      if (!bone) throw new Error(`The hero has no bone ${name}`);
      return bone;
    },
    chain(name) {
      const chain: THREE.Bone[] = [];
      for (let k = 0; bones.has(`${name}${k}`); k++) chain.push((bones.get(`${name}${k}`) as Bone).object);
      if (chain.length === 0) throw new Error(`The hero has no chain ${name}`);
      return chain;
    },
    express: (expression) => materials.express(expression),
  };
}
