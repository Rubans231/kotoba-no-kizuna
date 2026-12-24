import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { arc, clamp01, damp, easeInOutCubic, easeOutCubic, phase, rng, shake } from '../../../lib/scene3d/easing';
import { RARITY_HEX } from '../../../lib/scene3d/timelines';
import { BOARD_SIZE, ringCell } from '../../../lib/board';
import { rewardGlyph, rewardRarity } from '../../../lib/summon/rewards';
import type { Reward } from '../../../lib/summon/rewards';
import type { ChibiPose } from '../../../lib/chibi';
import { createBurst, createDrift, createPillar, createShockwave, glowSprite, glowTexture, sparkleTexture, textTexture } from '../engine/fx';
import type { SceneFactory } from '../Scene3D';

export interface BoardParams {
  tiles: Reward[];
  position: number;
  generous: boolean;
  pose: ChibiPose;
  /** Pictures of the pawn's poses that are drawn; `face` until any is. */
  pawn: { poses: Partial<Record<ChibiPose, string>>; face: string | null };
  /** The featured companion's face, for the landmark in the middle. */
  landmark: string | null;
  landmarkName: string;
  /** A new id throws the die; `fast` for ten rolls in a row. */
  roll: { id: number; die: number; fast: boolean } | null;
  /** A new id lights up the tile the pawn is on. */
  landing: { id: number; rarity: 3 | 4 | 5 | null } | null;
  /** A new id flips the tiles over: the board was made again. */
  modified: number;
  /** The tile under the pointer, or null. */
  onHover?: (tile: number | null) => void;
}

const TILE = 1.0;
const TILE_TOP = 0.2;

const KIND_COLOR: Record<string, number> = { item: 0x2f6b5b, gems: 0x2a5f8f, shards: 0x3f4aa0, freeRoll: 0x8a552e };
const tileColor = (r: Reward) => (r.kind === 'companion' ? RARITY_HEX[r.rarity] : KIND_COLOR[r.kind]);
const mark = (r: Reward) => (r.kind === 'gems' || r.kind === 'shards' ? String(r.amount) : r.kind === 'companion' ? '★'.repeat(r.rarity) : r.kind === 'freeRoll' ? 'FREE' : '');

/** The middle of tile `i`, on the board. */
function tileXZ(i: number): THREE.Vector2 {
  const { row, col } = ringCell(i);
  return new THREE.Vector2((col - 3) * TILE, (row - 3) * TILE);
}

/** One cell per tile: its glyph and its mark, for the tile's face. */
function drawLabel(ctx: CanvasRenderingContext2D, reward: Reward, start: boolean) {
  const s = ctx.canvas.width;
  ctx.clearRect(0, 0, s, s);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.font = `${s * 0.42}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  ctx.fillText(rewardGlyph(reward), s / 2, s * 0.42);
  const text = start ? 'START' : mark(reward);
  if (text) {
    ctx.font = `700 ${text.startsWith('★') ? s * 0.15 : s * 0.16}px Poppins, system-ui, sans-serif`;
    ctx.fillStyle = reward.kind === 'companion' && reward.rarity === 5 ? '#fff6d8' : '#ffffff';
    ctx.fillText(text, s / 2, s * 0.8);
  }
}

/** The face of a die, with its pips. */
function dieFace(value: number): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fbf7ee';
  ctx.fillRect(0, 0, s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.2, s / 2, s / 2, s * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(120,90,40,0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const spots: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [[0.27, 0.27], [0.73, 0.73]],
    3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
    4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
    5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
    6: [[0.27, 0.22], [0.73, 0.22], [0.27, 0.5], [0.73, 0.5], [0.27, 0.78], [0.73, 0.78]],
  };
  ctx.fillStyle = value === 1 ? '#c8102e' : '#1d1a24';
  for (const [x, y] of spots[value]) {
    ctx.beginPath();
    ctx.arc(x * s, y * s, value === 1 ? s * 0.13 : s * 0.085, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Which value is on each face of the box, in three.js's order (+x, -x, +y, -y, +z, -z). Opposite faces add to 7. */
const FACE_VALUES = [3, 4, 1, 6, 2, 5];
const FACE_NORMALS = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];

/** The turn that puts `value` on top, with a yaw. */
function restingQuaternion(value: number, yaw: number): THREE.Quaternion {
  const normal = FACE_NORMALS[FACE_VALUES.indexOf(value)];
  const up = new THREE.Quaternion().setFromUnitVectors(normal, new THREE.Vector3(0, 1, 0));
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(up);
}

/** A picture cut round, with a white rim: the pawn until her chibi poses are drawn. */
function roundFace(image: HTMLImageElement): THREE.CanvasTexture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s / 2 - 10, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();
  const side = Math.min(image.width, image.height);
  ctx.drawImage(image, (image.width - side) / 2, 0, side, side, 0, 0, s, s);
  ctx.restore();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

/**
 * The Standard Summon's board: 24 tiles round a square on a lacquered
 * table, a chibi pawn hopping from tile to tile, a die that is thrown and
 * lands on the number rolled, and the featured five-star over it all.
 */
export const boardScene: SceneFactory<BoardParams> = (stage, first) => {
  const { scene, camera } = stage;
  const high = stage.quality.tier === 'high';
  let params = first;
  const glow = glowTexture(stage);
  const soft = glowTexture(stage, 0.4);
  const sparkle = sparkleTexture(stage);

  // Light: warm key with soft shadows, a cool fill, a rim from behind.
  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x2a1a0c, 0.9));
  const key = new THREE.DirectionalLight(0xffe2b8, 2.2);
  key.position.set(4, 9, 5);
  if (stage.quality.shadows) {
    key.castShadow = true;
    key.shadow.mapSize.setScalar(stage.quality.shadows);
    key.shadow.camera.left = key.shadow.camera.bottom = -6;
    key.shadow.camera.right = key.shadow.camera.top = 6;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 25;
    key.shadow.bias = -0.0005;
    key.shadow.radius = 4;
  }
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fb0ff, 0.9);
  rim.position.set(-5, 4, -7);
  scene.add(rim);

  // The table: lacquered wood with a gold edge, on a felt floor.
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: 0x0d1a14, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.42;
  floor.receiveShadow = true;
  scene.add(floor);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x5a3212, roughness: 0.38, metalness: 0.1 });
  const base = new THREE.Mesh(new RoundedBoxGeometry(7.7, 0.4, 7.7, 3, 0.12), baseMat);
  base.position.y = -0.2;
  base.receiveShadow = true;
  base.castShadow = true;
  scene.add(base);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.25, metalness: 0.9, emissive: 0x3a2500, emissiveIntensity: 0.3 });
  const trim = new THREE.Mesh(new RoundedBoxGeometry(7.95, 0.22, 7.95, 3, 0.08), trimMat);
  trim.position.y = -0.32;
  scene.add(trim);
  // The inner field: felt, where the landmark stands.
  const field = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 4.9), new THREE.MeshStandardMaterial({ color: 0x173a2b, roughness: 0.9 }));
  field.rotation.x = -Math.PI / 2;
  field.position.y = 0.005;
  field.receiveShadow = true;
  scene.add(field);

  if (high) {
    // A little sheen on the lacquer and the gold.
    void import('three/addons/environments/RoomEnvironment.js').then(({ RoomEnvironment }) => {
      const pmrem = new THREE.PMREMGenerator(stage.renderer);
      const env = stage.track(pmrem.fromScene(new RoomEnvironment(), 0.04).texture);
      pmrem.dispose();
      scene.environment = env;
      scene.environmentIntensity = 0.35;
    });
  }

  // Tiles: rounded blocks with a face drawn on a canvas. Each has two faces
  // so that a flip can show the new board on its way over.
  const tileGeo = new RoundedBoxGeometry(TILE * 0.9, TILE_TOP, TILE * 0.9, 3, 0.06);
  const faceGeo = new THREE.PlaneGeometry(TILE * 0.82, TILE * 0.82);
  interface Tile {
    group: THREE.Group;
    body: THREE.Mesh<RoundedBoxGeometry, THREE.MeshStandardMaterial>;
    face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    ctx: CanvasRenderingContext2D;
    texture: THREE.CanvasTexture;
    glow: THREE.Sprite;
    reward: Reward;
    pending: Reward | null;
    flipAt: number;
    popAt: number;
  }
  const tiles: Tile[] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const texture = stage.track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const body = new THREE.Mesh(tileGeo, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.15 }));
    body.castShadow = true;
    body.receiveShadow = true;
    const face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
    face.rotation.x = -Math.PI / 2;
    face.position.y = TILE_TOP / 2 + 0.003;
    const halo = glowSprite(glow, 0xffd166, 1.6, 0);
    halo.position.y = 0.3;
    const group = new THREE.Group();
    const xz = tileXZ(i);
    group.position.set(xz.x, TILE_TOP / 2, xz.y);
    group.add(body, face, halo);
    scene.add(group);
    tiles.push({ group, body, face, ctx: canvas.getContext('2d')!, texture, glow: halo, reward: first.tiles[i], pending: null, flipAt: -1, popAt: -1 });
  }
  const paint = (tile: Tile, i: number, reward: Reward) => {
    tile.reward = reward;
    drawLabel(tile.ctx, reward, i === 0);
    tile.texture.needsUpdate = true;
    const color = new THREE.Color(tileColor(reward));
    tile.body.material.color.copy(color).multiplyScalar(0.75);
    const rarity = rewardRarity(reward);
    tile.body.material.emissive.copy(color);
    tile.body.material.emissiveIntensity = rarity === 5 ? 0.35 : 0.08;
    tile.body.material.metalness = rarity === 5 ? 0.6 : 0.15;
  };
  tiles.forEach((t, i) => paint(t, i, t.reward));
  const startRing = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.52, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
  startRing.rotation.x = -Math.PI / 2;
  startRing.position.set(tileXZ(0).x, TILE_TOP + 0.01, tileXZ(0).y);
  scene.add(startRing);

  // Where the pawn is: a ring of light on the tile.
  const here = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 40), new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  here.rotation.x = -Math.PI / 2;
  scene.add(here);

  // The landmark: the featured five-star in a gold ring, over a pedestal.
  const landmark = new THREE.Group();
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.0, 0.35, 48), new THREE.MeshStandardMaterial({ color: 0x2a1a08, roughness: 0.3, metalness: 0.6 }));
  pedestal.position.y = 0.17;
  pedestal.castShadow = pedestal.receiveShadow = true;
  landmark.add(pedestal);
  const pedestalRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.04, 12, 64), trimMat);
  pedestalRing.rotation.x = Math.PI / 2;
  pedestalRing.position.y = 0.33;
  landmark.add(pedestalRing);
  const medallion = new THREE.Group();
  medallion.position.y = 1.3;
  medallion.scale.setScalar(0.78);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.075, 16, 80), trimMat);
  const portraitMat = new THREE.MeshBasicMaterial({ color: 0x3b2a07, toneMapped: false });
  const portrait = new THREE.Mesh(new THREE.CircleGeometry(0.9, 64), portraitMat);
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.95, 64), new THREE.MeshStandardMaterial({ color: 0x6a4a0e, metalness: 0.8, roughness: 0.3 }));
  back.rotation.y = Math.PI;
  medallion.add(ring, portrait, back);
  const medallionGlow = glowSprite(glow, 0xffd166, 2.8, 0.3);
  medallionGlow.position.z = -0.1;
  medallion.add(medallionGlow);
  landmark.add(medallion);
  const name = textTexture(stage, first.landmarkName, { font: '700 72px Poppins, system-ui, sans-serif', color: '#ffd166', glow: 'rgba(0,0,0,0.9)', height: 110 });
  const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: name.texture, transparent: true, toneMapped: false }));
  nameSprite.scale.set(0.42 * name.aspect, 0.42, 1);
  nameSprite.position.y = 0.55;
  landmark.add(nameSprite);
  const motes = createDrift(stage, { count: 70, box: [3.2, 3, 3.2], color: 0xffd77a, size: [0.04, 0.09], wind: [0, 0.18, 0], sway: 0.2, texture: sparkle, opacity: 0.9 });
  motes.points.position.y = 1.6;
  landmark.add(motes.points);
  scene.add(landmark);
  if (first.landmark)
    void stage.loadTexture(first.landmark).then((t) => {
      portraitMat.map = t;
      portraitMat.color.set(0xffffff);
      portraitMat.needsUpdate = true;
    });

  // Dust in the lamplight over the whole table.
  const dust = createDrift(stage, { count: 140, box: [12, 6, 10], color: 0xffe6b0, size: [0.03, 0.07], wind: [0.02, 0.03, 0], sway: 0.4, texture: soft, opacity: 0.35 });
  dust.points.position.y = 2;
  scene.add(dust.points);

  // The pawn: a picture standing up, turned to the camera round its own axis.
  const pawn = new THREE.Group();
  const pawnMat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.04, toneMapped: false, side: THREE.DoubleSide });
  const pawnSize = 1.35;
  const pawnPlane = new THREE.Mesh(new THREE.PlaneGeometry(pawnSize, pawnSize).translate(0, pawnSize / 2, 0), pawnMat);
  const pawnHolder = new THREE.Group();
  pawnHolder.add(pawnPlane);
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.45), new THREE.MeshBasicMaterial({ map: glow, color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.01;
  pawn.add(pawnHolder, shadowPlane);
  scene.add(pawn);
  // The fallback token: a chess pawn of gold, until a picture is ready.
  const token = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.28, 0), new THREE.Vector2(0.28, 0.06), new THREE.Vector2(0.16, 0.14), new THREE.Vector2(0.1, 0.42), new THREE.Vector2(0.16, 0.46), new THREE.Vector2(0.06, 0.5), new THREE.Vector2(0.15, 0.62), new THREE.Vector2(0.0, 0.78)], 24),
    trimMat,
  );
  token.castShadow = true;
  pawnHolder.add(token);
  pawnPlane.visible = false;

  const textures = new Map<string, THREE.Texture>();
  const loadPawn = async (url: string, round: boolean) => {
    const cacheKey = `${round ? 'round:' : ''}${url}`;
    const cached = textures.get(cacheKey);
    if (cached) return cached;
    const image = await loadImage(url);
    const texture = round ? roundFace(image) : new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    stage.track(texture);
    textures.set(cacheKey, texture);
    return texture;
  };
  let shownUrl = '';
  const showPose = (p: BoardParams) => {
    const url = p.pawn.poses[p.pose] ?? p.pawn.poses.idle ?? Object.values(p.pawn.poses)[0] ?? null;
    const wanted = url ?? p.pawn.face;
    if (!wanted || wanted === shownUrl) return;
    shownUrl = wanted;
    void loadPawn(wanted, !url).then((texture) => {
      if (shownUrl !== wanted) return;
      pawnMat.map = texture;
      pawnMat.needsUpdate = true;
      pawnPlane.visible = true;
      token.visible = false;
      const image = texture.image as { width: number; height: number };
      pawnPlane.scale.x = url ? image.width / image.height : 1;
      pawnPlane.scale.y = url ? 1 : 0.8;
    });
  };

  // The die.
  const dieMats = FACE_VALUES.map((v) => new THREE.MeshStandardMaterial({ map: stage.track(dieFace(v)), roughness: 0.3, metalness: 0.0 }));
  const die = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.62, 0.62, 4, 0.1), dieMats);
  die.castShadow = true;
  die.visible = false;
  scene.add(die);
  const dieThrow = { start: -1, length: 0.7, from: new THREE.Vector3(), to: new THREE.Vector3(), spinAxis: new THREE.Vector3(1, 0, 0), rest: new THREE.Quaternion(), value: 1 };

  // Landing: a pillar, a ring and sparks on the tile.
  const pillar = createPillar(0xffffff, 0.42, 5);
  pillar.mesh.visible = false;
  scene.add(pillar.mesh);
  const wave = createShockwave(0xffffff);
  wave.mesh.rotation.x = -Math.PI / 2;
  scene.add(wave.mesh);
  const sparks = createBurst(stage, { count: 160, colors: [0xffffff, 0xffe08a], speed: [1.5, 4.5], life: [0.6, 1.3], size: [0.05, 0.12], shape: 'up', gravity: 6, drag: 0.8, texture: sparkle, seed: 4, twinkle: true });
  scene.add(sparks.points);
  const bigSparks = createBurst(stage, { count: 420, colors: [0xffd166, 0xffffff, 0xffb347], speed: [2.5, 7], life: [0.9, 1.9], size: [0.06, 0.16], shape: 'up', gravity: 5, drag: 0.6, stagger: 0.3, texture: sparkle, seed: 8, twinkle: true });
  scene.add(bigSparks.points);
  const landFx = { start: -1, rarity: null as 3 | 4 | 5 | null, color: new THREE.Color() };

  // A sweep of gold over the board when it is made again.
  const sweep = createShockwave(0xffd166);
  sweep.mesh.rotation.x = -Math.PI / 2;
  sweep.mesh.position.y = 0.3;
  scene.add(sweep.mesh);
  let modifiedAt = -1;

  // The pawn's walk: from one tile to the next, in a hop.
  const walk = { from: new THREE.Vector3(), to: new THREE.Vector3(), start: -1, length: 0.28 };
  const topOf = (i: number) => {
    const xz = tileXZ(i);
    return new THREE.Vector3(xz.x, TILE_TOP, xz.y);
  };
  pawn.position.copy(topOf(first.position));
  walk.to.copy(pawn.position);
  let position = first.position;

  // The camera looks down at the board, leaning towards the pawn when it moves.
  const look = new THREE.Vector3(0, 0.2, 0.35);
  const lookGoal = new THREE.Vector3();
  let zoom = 0;
  let busyUntil = 0;
  let now = 0;
  const busy = (seconds: number) => {
    busyUntil = Math.max(busyUntil, now + seconds);
    stage.setBusy(true);
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hovered: number | null = null;
  const canvas = stage.renderer.domElement;
  const onMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(tiles.map((t) => t.body))[0];
    const index = hit ? tiles.findIndex((t) => t.body === hit.object) : -1;
    const next = index >= 0 ? index : null;
    if (next !== hovered) {
      hovered = next;
      params.onHover?.(next);
      canvas.style.cursor = next === null ? '' : 'help';
    }
  };
  const onLeave = () => {
    if (hovered !== null) params.onHover?.(null);
    hovered = null;
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);

  let lastRoll = first.roll?.id ?? 0;
  let lastLanding = first.landing?.id ?? 0;
  let lastModified = first.modified;
  const random = rng(42);

  const apply = (p: BoardParams) => {
    const before = params;
    params = p;
    showPose(p);
    // New tiles: flipped over in a wave when the board was made again, else just redrawn.
    if (p.modified !== lastModified) {
      lastModified = p.modified;
      modifiedAt = now;
      busy(2.2);
      tiles.forEach((t, i) => {
        t.pending = p.tiles[i];
        // The wave starts at the pawn and runs both ways round.
        const d = Math.min((i - p.position + BOARD_SIZE) % BOARD_SIZE, (p.position - i + BOARD_SIZE) % BOARD_SIZE);
        t.flipAt = now + 0.15 + d * 0.06;
      });
    } else if (p.tiles !== before.tiles) {
      tiles.forEach((t, i) => {
        if (t.reward !== p.tiles[i] && t.flipAt < 0) paint(t, i, p.tiles[i]);
      });
    }
    baseMat.color.set(p.generous ? 0x6b3c1a : 0x5a3212);
    baseMat.emissive.set(p.generous ? 0x3a1a40 : 0x000000);
    // The pawn: a hop to the next tile, or straight there when it jumps further.
    if (p.position !== position) {
      const step = (p.position - position + BOARD_SIZE) % BOARD_SIZE;
      walk.from.copy(pawn.position);
      walk.to.copy(topOf(p.position));
      walk.start = step === 1 ? now : -1;
      walk.length = p.roll?.fast ? 0.14 : 0.28;
      if (step !== 1) pawn.position.copy(walk.to);
      position = p.position;
      busy(1);
    }
    if (p.roll && p.roll.id !== lastRoll) {
      lastRoll = p.roll.id;
      dieThrow.start = now;
      dieThrow.length = p.roll.fast ? 0.3 : 0.75;
      dieThrow.value = p.roll.die;
      // Thrown from the near edge towards the middle, landing beside the pawn.
      const at = topOf(p.position);
      dieThrow.from.set(at.x * 0.2 + 2.6, 3.2, 5.2);
      dieThrow.to.set(THREE.MathUtils.clamp(at.x * 0.45, -1.6, 1.6), 0.31, 1.55);
      dieThrow.spinAxis.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      dieThrow.rest.copy(restingQuaternion(p.roll.die, random() * Math.PI * 2));
      die.visible = true;
      busy(dieThrow.length + 1.5);
    }
    if (p.landing && p.landing.id !== lastLanding) {
      lastLanding = p.landing.id;
      landFx.start = now;
      landFx.rarity = p.landing.rarity;
      landFx.color.set(p.landing.rarity ? RARITY_HEX[p.landing.rarity] : 0xfff1c4);
      pillar.material.uniforms.uColor.value.copy(landFx.color);
      wave.material.uniforms.uColor.value.copy(landFx.color);
      const at = topOf(p.position);
      pillar.mesh.position.set(at.x, TILE_TOP, at.z);
      wave.mesh.position.set(at.x, TILE_TOP + 0.02, at.z);
      sparks.points.position.set(at.x, TILE_TOP, at.z);
      bigSparks.points.position.set(at.x, TILE_TOP, at.z);
      if (p.landing.rarity === 5) bigSparks.fire(now);
      else sparks.fire(now);
      tiles[p.position].popAt = now;
      busy(p.landing.rarity === 5 ? 2.5 : 1.5);
    }
  };

  stage.onFrame((t, dt) => {
    now = t;
    if (t > busyUntil) stage.setBusy(false);

    // The pawn hops.
    if (walk.start >= 0) {
      const k = clamp01((t - walk.start) / walk.length);
      pawn.position.lerpVectors(walk.from, walk.to, easeInOutCubic(k));
      pawn.position.y = TILE_TOP + arc(k) * 0.55;
      const squash = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.08 : 1;
      pawnHolder.scale.set(1 / squash, squash, 1);
      if (k >= 1) walk.start = -1;
    } else {
      // Idle: breathing; cheering: little jumps; dizzy: a wobble.
      const pose = params.pose;
      const bounce = pose === 'cheer' || pose === 'jump' ? Math.abs(Math.sin(t * 7)) * 0.22 : 0;
      pawn.position.y = TILE_TOP + bounce;
      const breathe = 1 + Math.sin(t * 3.2) * 0.025;
      pawnHolder.scale.set(1 / breathe, breathe, 1);
      pawnHolder.rotation.z = pose === 'dizzy' ? Math.sin(t * 6) * 0.12 : 0;
    }
    shadowPlane.scale.setScalar(1 - (pawn.position.y - TILE_TOP) * 0.6);
    // Turned to the camera round the vertical only, like a cardboard standee.
    pawnHolder.rotation.y = Math.atan2(camera.position.x - pawn.position.x, camera.position.z - pawn.position.z);
    here.position.set(walk.to.x, TILE_TOP + 0.012, walk.to.z);
    here.material.opacity = 0.55 + Math.sin(t * 4) * 0.25;

    // Tiles: five-stars glow; a landed tile pops; a flipped one turns over.
    tiles.forEach((tile, i) => {
      const rarity = rewardRarity(tile.reward);
      tile.glow.material.opacity = rarity === 5 ? 0.35 + Math.sin(t * 2.5 + i) * 0.15 : 0;
      tile.body.material.emissiveIntensity = rarity === 5 ? 0.3 + Math.sin(t * 2.5 + i) * 0.12 : 0.08;
      let lift = 0;
      if (tile.popAt >= 0) {
        const k = t - tile.popAt;
        lift = k < 0.6 ? Math.sin(clamp01(k / 0.6) * Math.PI) * 0.22 : 0;
        if (k >= 0.6) tile.popAt = -1;
      }
      if (tile.flipAt >= 0) {
        const k = clamp01((t - tile.flipAt) / 0.5);
        if (k > 0) {
          tile.group.rotation.x = easeInOutCubic(k) * Math.PI * 2;
          lift = Math.sin(k * Math.PI) * 0.45;
          if (k >= 0.5 && tile.pending) {
            paint(tile, i, tile.pending);
            tile.pending = null;
          }
          if (k >= 1) {
            tile.flipAt = -1;
            tile.group.rotation.x = 0;
          }
        }
      }
      tile.group.position.y = TILE_TOP / 2 + lift;
    });

    // The landmark turns slowly and bobs.
    medallion.position.y = 1.3 + Math.sin(t * 1.3) * 0.06;
    medallion.lookAt(camera.position);
    medallion.rotateY(Math.sin(t * 0.6) * 0.25);
    ring.rotation.z = t * 0.4;
    medallionGlow.material.opacity = 0.24 + Math.sin(t * 2) * 0.08;

    // The die: an arc with bounces, tumbling less and less until it rests on its number.
    if (dieThrow.start >= 0) {
      const k = clamp01((t - dieThrow.start) / dieThrow.length);
      const fly = clamp01(k / 0.62);
      const pos = new THREE.Vector3().lerpVectors(dieThrow.from, dieThrow.to, easeOutCubic(k));
      let y = dieThrow.from.y * (1 - fly) * (1 - fly) + 0.31;
      if (k > 0.62) y = 0.31 + arc(phase(k, 0.62, 0.84)) * 0.32 + arc(phase(k, 0.84, 1)) * 0.08;
      pos.y = y;
      die.position.copy(pos);
      const turn = (1 - easeOutCubic(k)) * Math.PI * 5;
      die.quaternion.copy(dieThrow.rest).multiply(new THREE.Quaternion().setFromAxisAngle(dieThrow.spinAxis, turn));
      const left = t - dieThrow.start - dieThrow.length;
      // It stays a moment, then sinks away.
      const fade = clamp01((left - 1.1) / 0.35);
      die.scale.setScalar(1 - easeOutCubic(fade));
      if (fade >= 1) {
        die.visible = false;
        dieThrow.start = -1;
      }
    }

    // Landing.
    if (landFx.start >= 0) {
      const k = t - landFx.start;
      const big = landFx.rarity === 5 ? 1.6 : landFx.rarity ? 1.15 : 0.8;
      pillar.mesh.visible = k < 1.6;
      pillar.mesh.scale.set(big, easeOutCubic(clamp01(k / 0.3)) * big, big);
      pillar.material.uniforms.uOpacity.value = (1 - phase(k, 0.5, 1.6)) * 0.8;
      pillar.material.uniforms.uTime.value = t;
      const w = easeOutCubic(clamp01(k / 0.8));
      wave.mesh.scale.setScalar(0.5 + w * 3.5 * big);
      wave.material.uniforms.uOpacity.value = (1 - w) * 1.2;
      if (k > 2.6) landFx.start = -1;
    }
    sparks.update(t);
    bigSparks.update(t);

    // The board made again: a gold ring sweeps out from the middle.
    if (modifiedAt >= 0) {
      const k = clamp01((t - modifiedAt) / 1.4);
      sweep.mesh.scale.setScalar(1 + easeOutCubic(k) * 10);
      sweep.material.uniforms.uOpacity.value = Math.sin(k * Math.PI) * 0.6;
      trimMat.emissiveIntensity = 0.3 + Math.sin(k * Math.PI) * 1.2;
      if (k >= 1) modifiedAt = -1;
    }

    // The camera.
    const moving = walk.start >= 0 || dieThrow.start >= 0 || (landFx.start >= 0 && t - landFx.start < 1.2);
    lookGoal.set(0, 0.2, 0.35);
    if (moving) lookGoal.lerp(pawn.position, 0.25);
    look.lerp(lookGoal, damp(0.45, dt));
    zoom += ((moving ? 1 : 0) - zoom) * damp(0.6, dt);
    const sway = Math.sin(t * 0.25) * 0.35;
    const dist = 11.8 - zoom * 1.2;
    // Steep enough that the landmark hides no tile behind it.
    camera.position.set(sway + look.x * 0.3, look.y + dist * 0.8, look.z + dist * 0.6);
    const quake = landFx.rarity === 5 && landFx.start >= 0 ? shake(t - landFx.start, 0.5, 0.06) : { x: 0, y: 0 };
    camera.position.x += quake.x;
    camera.position.y += quake.y;
    camera.lookAt(look);
    const aspect = stage.size.width / stage.size.height;
    // Narrow windows: further back, so the whole board fits.
    camera.fov = aspect < 1.25 ? 40 + (1.25 - aspect) * 22 : 40;
    camera.updateProjectionMatrix();

    motes.update(t);
    dust.update(t);
  });

  stage.setBloom(0.35, 0.4, 0.88);
  showPose(first);
  return {
    update: apply,
    dispose: () => {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
    },
  };
};
