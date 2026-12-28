import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BIOMES } from '../../lib/world/biomes';
import { heightAt, kitAsset } from '../../lib/world/generate';
import type { WorldPlan } from '../../lib/world/generate';
import { Obstacles, moveWithCollisions } from '../../lib/world/movement';
import type { SceneFactory, SceneHandle } from '../scene3d/Scene3D';
import type { Stage } from '../scene3d/engine/stage';
import { companionInWorld } from './cast/companion';
import { makeFigure } from './cast/figure';
import { FACING, JOG, SPRINT, WALK, move } from './cast/locomotion';

/**
 * The world, in three.js: the ground and water of the plan, a painted sky,
 * the kit (public/world/kit.glb) drawn as instanced meshes coloured by the
 * biome, a low warm sun with soft shadows, the player walking in third
 * person, the companion following (as her model, or a picture that always faces you), and
 * the others standing at the places, to be talked to.
 *
 * Everything it makes is in the stage's scene or tracked by it, so leaving
 * the page frees it all on the GPU (the language model needs it).
 */

export interface WorldPerson {
  id: string;
  name: string;
  /** Whose model she has, if she has one (src/data/cast.json). */
  characterId: string;
  /** Her sprite, to stand as a picture; null: without a model nobody is drawn. */
  sprite: string | null;
  x: number;
  z: number;
}

export interface WorldStatus {
  fps: number;
  drawCalls: number;
  triangles: number;
  instances: number;
  tier: 'high' | 'low';
  /** Someone close enough to talk to. */
  near: { id: string; name: string } | null;
  place: string | null;
  loading: boolean;
}

export interface WorldSceneParams {
  plan: WorldPlan;
  companion: { name: string; characterId: string; sprite: string | null } | null;
  /** Walking, instead of jogging (C). */
  walking: boolean;
  onWalk: () => void;
  people: WorldPerson[];
  onStatus: (status: WorldStatus) => void;
  onTalk: (id: string) => void;
}

const KIT_URL = `${import.meta.env.BASE_URL}world/kit.glb`;
const PERSON_HEIGHT = 1.65;
const TALK_DISTANCE = 3.2;
/** Roles that move in the wind, and how much. */
const SWAY: Record<string, number> = { leaf: 0.035, blossom: 0.035, grass: 0.12, flower: 0.1 };
/** Roles that light themselves: drawn unlit and bright, so the bloom picks them up. */
const GLOWING = new Set(['window', 'glow']);
const CASTS_SHADOW = new Set(['tree', 'building', 'landmark', 'rock', 'prop', 'player']);

type Parts = { geometry: THREE.BufferGeometry; role: string }[];

/** The kit's meshes by asset name, each split into its parts by role. */
async function loadKit(): Promise<Map<string, Parts>> {
  const gltf = await new GLTFLoader().loadAsync(KIT_URL);
  gltf.scene.updateMatrixWorld(true);
  const kit = new Map<string, Parts>();
  gltf.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    // A mesh with several materials comes as a group of meshes named after the asset.
    const owner = mesh.parent && mesh.parent !== gltf.scene ? mesh.parent : mesh;
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const role = (mesh.material as THREE.Material).name;
    const parts = kit.get(owner.name) ?? [];
    parts.push({ geometry, role });
    kit.set(owner.name, parts);
  });
  return kit;
}

/** Materials of the roles, coloured by the biome; plants sway in the wind. */
function roleMaterials(palette: Record<string, string>, time: { value: number }) {
  const made = new Map<string, THREE.Material>();
  return (role: string): THREE.Material => {
    const known = made.get(role);
    if (known) return known;
    const colour = new THREE.Color(palette[role] ?? '#ff00ff');
    let material: THREE.Material;
    if (GLOWING.has(role)) {
      // Warm and a little brighter than lit things, so the bloom softens them; not white.
      material = new THREE.MeshBasicMaterial({ color: colour.multiplyScalar(1.15), toneMapped: false });
    } else {
      const lambert = new THREE.MeshLambertMaterial({ color: colour, vertexColors: true, side: role === 'grass' || role === 'flower' ? THREE.DoubleSide : THREE.FrontSide });
      const sway = SWAY[role];
      if (sway) {
        lambert.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = time;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;')
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
#ifdef USE_INSTANCING
              float phase = instanceMatrix[3][0] * 0.31 + instanceMatrix[3][2] * 0.23;
#else
              float phase = 0.0;
#endif
              float bend = max(0.0, position.y) * ${sway.toFixed(3)};
              transformed.x += sin(uTime * 1.7 + phase) * bend;
              transformed.z += cos(uTime * 1.3 + phase * 1.3) * bend * 0.6;`,
            );
        };
      }
      material = lambert;
    }
    material.name = role;
    made.set(role, material);
    return material;
  };
}

/** The ground: the plan's heights, coloured grass, sand by the water, rock on slopes, dirt on roads. */
function makeTerrain(plan: WorldPlan): THREE.Mesh {
  const biome = BIOMES[plan.biome];
  const { size, segments, heights, road, water } = plan;
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k < positions.count; k++) positions.setY(k, heights[k]);
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal as THREE.BufferAttribute;
  const colours = new Float32Array(positions.count * 3);
  const c = new THREE.Color();
  const grass = new THREE.Color(biome.ground.grass);
  const grass2 = new THREE.Color(biome.ground.grass2);
  const dirt = new THREE.Color(biome.ground.dirt);
  const sand = new THREE.Color(biome.ground.sand);
  const rock = new THREE.Color(biome.ground.rock);
  const snow = biome.ground.snow ? new THREE.Color(biome.ground.snow) : null;
  const peak = water + biome.terrain.amplitude * 0.9;
  for (let k = 0; k < positions.count; k++) {
    const x = positions.getX(k);
    const z = positions.getZ(k);
    const y = heights[k];
    // Patches of two greens, like brush strokes.
    const patch = 0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.09 + Math.sin(x * 0.05) * 2);
    c.copy(grass).lerp(grass2, patch);
    const steep = 1 - normals.getY(k);
    c.lerp(rock, THREE.MathUtils.smoothstep(steep, 0.18, 0.38));
    c.lerp(sand, 1 - THREE.MathUtils.smoothstep(y, water + 0.3, water + 1.4));
    c.lerp(dirt, road[k] * 0.9);
    if (snow) c.lerp(snow, THREE.MathUtils.smoothstep(y, peak * 0.5, peak) * (1 - steep));
    colours.set([c.r, c.g, c.b], k * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  return mesh;
}

/** A painted sky: the horizon's warmth up to the zenith's blue, a soft glow around the sun. */
function makeSky(plan: WorldPlan, sunDirection: THREE.Vector3): THREE.Mesh {
  const { sky } = BIOMES[plan.biome];
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(sky.zenith) },
      horizon: { value: new THREE.Color(sky.horizon) },
      sunColour: { value: new THREE.Color(sky.sun) },
      sunDirection: { value: sunDirection.clone() },
    },
    vertexShader: `varying vec3 vDirection;
      void main() { vDirection = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sunColour; uniform vec3 sunDirection; varying vec3 vDirection;
      void main() {
        float up = clamp(vDirection.y, 0.0, 1.0);
        vec3 colour = mix(horizon, zenith, pow(up, 0.55));
        float sun = max(dot(normalize(vDirection), normalize(sunDirection)), 0.0);
        colour += sunColour * (pow(sun, 12.0) * 0.35 + pow(sun, 400.0) * 1.2);
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), material);
}

/** A soft dark spot under someone, instead of a shadow of a flat picture. */
function blobTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(20,30,35,0.45)');
  gradient.addColorStop(1, 'rgba(20,30,35,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/**
 * A 2D character standing in the 3D world: turns around its upright axis to
 * face the camera, flips like a paper card when she turns the other way,
 * bobs when walking, breathes when still.
 */
class Billboard {
  readonly root = new THREE.Group();
  private readonly card: THREE.Mesh;
  private flip = 1;
  private facing = 1;
  private width = 1;
  private walked = 0;
  private readonly was = new THREE.Vector3();

  constructor(stage: Stage, sprite: string, blob: THREE.Texture) {
    const geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const material = new THREE.MeshBasicMaterial({ transparent: false, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xf4efe8 });
    this.card = new THREE.Mesh(geometry, material);
    this.card.visible = false;
    this.root.add(this.card);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
    shadow.position.y = 0.04;
    this.root.add(shadow);
    void stage.loadTexture(sprite).then((texture) => {
      const image = texture.image as { width: number; height: number };
      this.width = PERSON_HEIGHT * (image.width / Math.max(1, image.height));
      material.map = texture;
      material.needsUpdate = true;
      this.card.visible = true;
    });
  }

  /** Turns `towards` the camera; `sideways`: how she moves across the view (her card flips with it). */
  update(t: number, dt: number, camera: THREE.Camera, sideways = 0): void {
    const { x, z } = this.root.position;
    const moving = Math.hypot(x - this.was.x, z - this.was.z) > 1e-3;
    this.was.copy(this.root.position);
    this.card.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z);
    if (Math.abs(sideways) > 0.3) this.facing = Math.sign(sideways);
    // A quick turn through the edge, like a card.
    this.flip += (this.facing - this.flip) * Math.min(1, dt * 10);
    this.walked = moving ? this.walked + dt : 0;
    const bob = moving ? Math.abs(Math.sin(this.walked * 9)) * 0.06 : 0;
    const breath = moving ? 1 : 1 + Math.sin(t * 2.1) * 0.008;
    this.card.position.y = bob;
    this.card.scale.set(this.width * this.flip, PERSON_HEIGHT * breath, 1);
  }
}

export const createWorldScene: SceneFactory<WorldSceneParams> = async (stage, initial) => {
  let params = initial;
  const { plan } = initial;
  const biome = BIOMES[plan.biome];
  const { scene, camera, renderer } = stage;
  const time = { value: 0 };

  // --- Light, sky, fog: a low warm sun, cool shade, hazy distance. ---
  camera.fov = 55;
  camera.near = 0.2;
  camera.far = 1200;
  camera.updateProjectionMatrix();
  renderer.info.autoReset = false;
  scene.fog = new THREE.Fog(biome.fog, 60, 340);
  const elevation = THREE.MathUtils.degToRad(biome.light.elevation);
  const azimuth = THREE.MathUtils.degToRad(biome.light.azimuth);
  const sunDirection = new THREE.Vector3(Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.cos(azimuth));
  scene.add(new THREE.HemisphereLight(biome.light.sky, biome.light.ground, biome.light.hemiIntensity));
  const sun = new THREE.DirectionalLight(biome.light.sun, biome.light.sunIntensity);
  if (stage.quality.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(stage.quality.shadows * 2);
    const box = sun.shadow.camera;
    box.left = box.bottom = -45;
    box.right = box.top = 45;
    box.near = 1;
    box.far = 260;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
  }
  scene.add(sun, sun.target);
  scene.add(makeSky(plan, sunDirection));
  stage.setBloom(0.32, 0.6, 0.92);

  // --- Ground and water. ---
  scene.add(makeTerrain(plan));
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(plan.size * 3, plan.size * 3).rotateX(-Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: biome.water, transparent: true, opacity: 0.82, shininess: 80, specular: 0x9fc9cc }),
  );
  water.position.y = plan.water;
  scene.add(water);

  // --- The kit, instanced: one draw per asset and role. ---
  const kit = await loadKit();
  const material = roleMaterials(biome.palette, time);
  const byAsset = new Map<string, typeof plan.placed>();
  for (const p of plan.placed) byAsset.set(p.asset, [...(byAsset.get(p.asset) ?? []), p]);
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let instances = 0;
  for (const [asset, placed] of byAsset) {
    const parts = kit.get(asset);
    if (!parts) continue;
    const category = kitAsset(asset)?.category ?? '';
    for (const { geometry, role } of parts) {
      const mesh = new THREE.InstancedMesh(geometry, material(role), placed.length);
      placed.forEach((p, i) => {
        rotation.setFromAxisAngle(up, p.rotation);
        matrix.compose(new THREE.Vector3(p.x, p.y, p.z), rotation, new THREE.Vector3(p.scale, p.scale, p.scale));
        mesh.setMatrixAt(i, matrix);
      });
      mesh.castShadow = CASTS_SHADOW.has(category) && stage.quality.shadows !== false;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
    instances += placed.length;
  }

  // --- The player: the same main character as in the city. ---
  const hero = await makeFigure(stage, 'hero', biome.palette.accent);
  const player = hero.root;
  player.position.set(plan.spawn.x, heightAt(plan, plan.spawn.x, plan.spawn.z), plan.spawn.z);
  scene.add(player);

  // --- People: the companion with you, the others at the places. ---
  const blob = stage.track(blobTexture());
  const inWorld = (who: { characterId: string; sprite: string | null }) => companionInWorld(stage, who, biome.palette.accent, (sprite) => new Billboard(stage, sprite, blob), () => player.position);
  const companion = initial.companion && inWorld(initial.companion);
  if (companion) {
    companion.root.position.copy(player.position).add(new THREE.Vector3(1.5, 0, 1.5));
  }
  const people = initial.people.flatMap((person) => {
    const board = inWorld(person);
    if (!board) return [];
    board.root.position.set(person.x, heightAt(plan, person.x, person.z), person.z);
    return [{ person, board }];
  });

  // --- Walking: keys, a camera to drag around, collisions. ---
  const obstacles = new Obstacles(plan);
  const keys = new Set<string>();
  // Behind the player, looking across the square at the library.
  const hub = plan.regions[0];
  const view = { yaw: Math.atan2(plan.spawn.x - hub.x, plan.spawn.z - hub.z), pitch: 0.38, distance: 9, targetDistance: 9 };
  const isTyping = (target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
  };
  const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'e', 'c']);
  const onKeyDown = (event: KeyboardEvent) => {
    if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (!MOVE_KEYS.has(key)) return;
    event.preventDefault();
    if (key === 'e' && !event.repeat && near) params.onTalk(near.id);
    if (key === 'c' && !event.repeat) params.onWalk();
    keys.add(key);
  };
  const onKeyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
  const onBlur = () => keys.clear();
  const canvas = renderer.domElement;
  let dragging: number | null = null;
  const onPointerDown = (event: PointerEvent) => {
    dragging = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (dragging !== event.pointerId) return;
    view.yaw -= event.movementX * 0.005;
    view.pitch = THREE.MathUtils.clamp(view.pitch + event.movementY * 0.004, 0.08, 1.25);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (dragging === event.pointerId) dragging = null;
  };
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    view.targetDistance = THREE.MathUtils.clamp(view.targetDistance * (1 + Math.sign(event.deltaY) * 0.12), 3.5, 22);
  };
  const onMenu = (event: Event) => event.preventDefault();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onMenu);
  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';

  let near: { id: string; name: string } | null = null;
  let facing = Math.PI;
  let frames = 0;
  let since = 0;
  const cameraTarget = new THREE.Vector3();
  const right = new THREE.Vector3();
  const companionLast = new THREE.Vector3();
  /** Where the player was a frame ago. */
  const was = { x: 0, z: 0, turn: 0 };
  let velocity = { x: 0, z: 0 };

  stage.onFrame((t, dt) => {
    time.value = t;
    // --- Move the player, relative to where the camera looks. ---
    was.x = player.position.x;
    was.z = player.position.z;
    was.turn = player.rotation.y;
    const forward = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    const strafe = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const moving = forward !== 0 || strafe !== 0;
    const pace = !moving ? 0 : keys.has('shift') ? SPRINT : params.walking ? WALK : JOG;
    // Forward is away from the camera (yaw + π); right turns clockwise from it, seen from above,
    // so strafing subtracts. (Adding it had A and D mirrored.)
    const angle = view.yaw + Math.PI - Math.atan2(strafe, forward);
    velocity = move(velocity, { x: Math.sin(angle) * pace, z: Math.cos(angle) * pace }, dt);
    if (moving) facing = angle;
    if (velocity.x !== 0 || velocity.z !== 0) {
      const moved = moveWithCollisions(plan, obstacles, player.position.x, player.position.z, velocity.x * dt, velocity.z * dt, 0.35);
      player.position.x = moved.x;
      player.position.z = moved.z;
    }
    player.position.y = heightAt(plan, player.position.x, player.position.z);
    player.rotation.y += (Math.atan2(Math.sin(facing - player.rotation.y), Math.cos(facing - player.rotation.y))) * (1 - Math.exp(-FACING * dt));
    const gone = Math.hypot(player.position.x - was.x, player.position.z - was.z);
    // Where the camera looks; from the front, back at you.
    const ahead = Math.atan2(Math.sin(view.yaw + Math.PI - player.rotation.y), Math.cos(view.yaw + Math.PI - player.rotation.y));
    const turned = Math.atan2(Math.sin(player.rotation.y - was.turn), Math.cos(player.rotation.y - was.turn));
    hero.update(t, dt, { speed: dt > 0 ? gone / dt : 0, turning: dt > 0 ? turned / dt : 0, airborne: false, rising: 0, look: moving || Math.abs(ahead) > 1.9 ? 0 : ahead });

    // --- The camera, behind and above, never under the ground. ---
    view.distance += (view.targetDistance - view.distance) * Math.min(1, dt * 8);
    cameraTarget.set(player.position.x, player.position.y + 1.5, player.position.z);
    const horizontal = Math.cos(view.pitch) * view.distance;
    const cx = cameraTarget.x + Math.sin(view.yaw) * horizontal;
    const cz = cameraTarget.z + Math.cos(view.yaw) * horizontal;
    // Above the ground all the way from the player to the camera, so no hill comes between.
    let cy = cameraTarget.y + Math.sin(view.pitch) * view.distance;
    for (let k = 1; k <= 6; k++) {
      const f = k / 6;
      const ground = heightAt(plan, cameraTarget.x + (cx - cameraTarget.x) * f, cameraTarget.z + (cz - cameraTarget.z) * f) + 0.8;
      // The line to the camera rises with f: lift the camera so that it passes over this point.
      if (cameraTarget.y + (cy - cameraTarget.y) * f < ground) cy = cameraTarget.y + (ground - cameraTarget.y) / f;
    }
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 12));
    camera.lookAt(cameraTarget);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);

    // --- Shadows around the player, from the sun. ---
    sun.position.copy(player.position).addScaledVector(sunDirection, 120);
    sun.target.position.copy(player.position);

    // --- She keeps up, a little behind at your side: faster the further she is. ---
    if (companion) {
      const spot = new THREE.Vector3(-Math.sin(facing) * 0.8 + Math.cos(facing) * 1.4, 0, -Math.cos(facing) * 0.8 - Math.sin(facing) * 1.4).add(player.position);
      const root = companion.root.position;
      companionLast.copy(root);
      const gap = Math.hypot(spot.x - root.x, spot.z - root.z);
      if (gap > 0.25) {
        const pace = Math.min(gap, Math.min(SPRINT * 1.2, gap * 2.2) * dt);
        const moved = moveWithCollisions(plan, obstacles, root.x, root.z, ((spot.x - root.x) / gap) * pace, ((spot.z - root.z) / gap) * pace, 0.3);
        root.x = moved.x;
        root.z = moved.z;
      }
      // Too far behind (stuck behind a house): she catches up.
      if (Math.hypot(player.position.x - root.x, player.position.z - root.z) > 25) root.set(spot.x, 0, spot.z);
      root.y = heightAt(plan, root.x, root.z);
      const step = root.clone().sub(companionLast);
      companion.update(t, dt, camera, step.dot(right) / Math.max(dt, 1e-3));
    }

    // --- The others: whoever is close can be talked to. ---
    near = null;
    for (const { person, board } of people) {
      board.update(t, dt, camera);
      if (Math.hypot(person.x - player.position.x, person.z - player.position.z) < TALK_DISTANCE) near = { id: person.id, name: person.name };
    }

    // --- What the page shows: every quarter second. ---
    frames++;
    since += dt;
    if (since >= 0.25) {
      const place = plan.regions.find((r) => Math.hypot(r.x - player.position.x, r.z - player.position.z) < r.radius + 4)?.name ?? null;
      params.onStatus({
        fps: Math.round(frames / since),
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        instances,
        tier: stage.quality.tier,
        near,
        place,
        loading: false,
      });
      frames = 0;
      since = 0;
    }
    renderer.info.reset();
  });

  // Development: the app lab can move the player, to check a place or talking without walking there.
  if (import.meta.env.DEV) {
    (window as { __world?: unknown }).__world = {
      plan,
      people: initial.people,
      teleport: (x: number, z: number) => player.position.set(x, heightAt(plan, x, z), z),
    };
  }

  const handle: SceneHandle<WorldSceneParams> = {
    update(next) {
      params = next;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onMenu);
      // Geometries of the kit that weren't placed aren't in the scene.
      for (const parts of kit.values()) for (const { geometry } of parts) geometry.dispose();
    },
  };
  return handle;
};

export default createWorldScene;
