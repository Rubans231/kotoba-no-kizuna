import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { BLOCK, BLOCKS, KERB, PITCH, RAIL, RAIL_LENGTH, RIVER, ROAD, SIZE, STREETS, railAt } from '../../../lib/world/city/plan';
import type { CityPlan } from '../../../lib/world/city/plan';
import { DECK } from '../../../lib/world/city/walk';
import { placed } from './pieces';
import type { Materials, Shared } from './pieces';

/**
 * Underfoot: asphalt with its markings painted by the shader (wet, and so
 * mirroring, at night), paved blocks, parks, the river with its quays and
 * bridges, the railway on its pillars, and pools of lamplight.
 */

const f = (n: number) => n.toFixed(3);

function roadMaterial(shared: Shared): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = shared.night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStreet;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStreet = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uNight;
varying vec2 vStreet;
float grain(vec2 p) { vec2 q = fract(p * vec2(0.1031, 0.1137)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
float soft(vec2 p) { vec2 i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t); return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), t.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + vec2(1.0)), t.x), t.y); }
float bars(float x) { float w = max(fwidth(x), 0.001), t = abs(fract(x) - 0.5); return mix(clamp((0.27 - t) / w + 0.5, 0.0, 1.0), 0.54, smoothstep(0.3, 0.7, w)); }
float painted(float x, float a, float b) { float w = max(fwidth(x), 0.001); return clamp((x - a) / w + 0.5, 0.0, 1.0) * clamp((b - x) / w + 0.5, 0.0, 1.0); }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
vec2 mid = (floor(vStreet / ${f(PITCH)}) + 0.5) * ${f(PITCH)};
if (vStreet.y > ${f(RIVER.from)} && vStreet.y < ${f(RIVER.to)} && abs(vStreet.x - mid.x) > ${f(DECK)}) discard;
float inCity = step(max(abs(vStreet.x), abs(vStreet.y)), ${f(SIZE / 2)});
float wear = soft(vStreet * 0.22) * 0.6 + soft(vStreet * 3.0) * 0.4;
vec3 road = mix(vec3(0.045, 0.05, 0.06), vec3(0.085, 0.088, 0.095), wear);
vec2 away = abs(vStreet - mid);
float alongZ = step(away.x, ${f(ROAD / 2)}) * step(${f(ROAD / 2 + 4.2)}, away.y);
float alongX = step(away.y, ${f(ROAD / 2)}) * step(${f(ROAD / 2 + 4.2)}, away.x);
float dashZ = step(0.5, fract(vStreet.y / 6.0)), dashX = step(0.5, fract(vStreet.x / 6.0));
float yellow = painted(away.x, 0.12, 0.26) * alongZ + painted(away.y, 0.12, 0.26) * alongX;
float white = (painted(away.x, 3.72, 3.88) * dashZ + painted(away.x, 7.3, 7.44)) * alongZ + (painted(away.y, 3.72, 3.88) * dashX + painted(away.y, 7.3, 7.44)) * alongX;
float zebraZ = step(away.x, 7.1) * painted(away.y, ${f(ROAD / 2 + 0.5)}, ${f(ROAD / 2 + 3.3)}) * bars(vStreet.x / 1.1);
float zebraX = step(away.y, 7.1) * painted(away.x, ${f(ROAD / 2 + 0.5)}, ${f(ROAD / 2 + 3.3)}) * bars(vStreet.y / 1.1);
white += zebraZ + zebraX;
road = mix(road, vec3(0.85, 0.6, 0.12), clamp(yellow, 0.0, 1.0) * inCity);
road = mix(road, vec3(0.72), clamp(white, 0.0, 1.0) * inCity * (0.7 + 0.3 * wear));
diffuseColor.rgb = road;
float puddle = smoothstep(0.5, 0.72, soft(vStreet * 0.12 + 4.0));`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.85, mix(0.38, 0.06, puddle), smoothstep(0.25, 1.0, uNight));');
  };
  material.customProgramCacheKey = () => 'city-road';
  return material;
}

function paving(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPaved;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaved = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPaved;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
vec2 tile = vPaved / 1.5, slab = fract(tile), width = max(fwidth(tile), vec2(0.001));
vec2 joint = clamp((0.04 - min(slab, 1.0 - slab)) / width + 0.5, 0.0, 1.0);
float shade = 0.88 + 0.12 * fract(sin(dot(floor(tile), vec2(12.9898, 78.233))) * 43758.5453);
diffuseColor.rgb *= shade * (1.0 - 0.3 * max(joint.x, joint.y) * (1.0 - smoothstep(0.2, 0.6, max(width.x, width.y))));`,
      );
  };
  material.customProgramCacheKey = () => 'city-paving';
  return material;
}

function waterMaterial(shared: Shared): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#1b5566', roughness: 0.07, metalness: 0.55 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRiver;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRiver = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vRiver;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
vec2 ripple = vec2(sin(vRiver.x * 0.9 + uTime * 1.3 + sin(vRiver.y * 0.5) * 1.5), cos(vRiver.y * 1.3 - uTime + sin(vRiver.x * 0.35) * 2.0)) * 0.07;
normal = normalize(normal + (viewMatrix * vec4(ripple.x, 0.0, ripple.y, 0.0)).xyz);`,
      );
  };
  material.customProgramCacheKey = () => 'city-river';
  return material;
}

/** Soft rounds of light on the ground. */
export function lightPools(stage: Stage, count: number): THREE.InstancedMesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.3)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  const map = stage.track(new THREE.CanvasTexture(canvas));
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, count);
  mesh.frustumCulled = false;
  mesh.visible = count > 0;
  stage.scene.add(mesh);
  return mesh;
}

export function addStreets(stage: Stage, plan: CityPlan, materials: Materials, shared: Shared): { setNight(night: number): void } {
  const { scene } = stage;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3800, 3800).rotateX(-Math.PI / 2), roadMaterial(shared));
  ground.receiveShadow = true;
  scene.add(ground);

  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), paving(), plan.blocks.length);
  plan.blocks.forEach((block, i) => {
    blocks.setMatrixAt(i, placed(matrix, block.x, 0, block.z, 0, [BLOCK, KERB, BLOCK]));
    blocks.setColorAt(i, colour.set(block.park ? '#6f9458' : '#a49f98'));
  });
  blocks.receiveShadow = true;
  scene.add(blocks);

  const river = new THREE.Mesh(new THREE.PlaneGeometry(3800, RIVER.to - RIVER.from).rotateX(-Math.PI / 2), waterMaterial(shared));
  river.position.set(0, -2.4, (RIVER.from + RIVER.to) / 2);
  scene.add(river);

  // Boxes: quays, bridges, their rails, and the railway.
  const boxes: { role: string; at: [number, number, number]; size: [number, number, number]; turn: number }[] = [];
  const box = (role: string, at: [number, number, number], size: [number, number, number], turn = 0) => boxes.push({ role, at, size, turn });
  const width = RIVER.to - RIVER.from;
  const middle = (RIVER.from + RIVER.to) / 2;
  for (const z of [RIVER.from, RIVER.to]) {
    box('stone', [0, -1.6, z], [3800, 3.1, 0.7]);
    for (let i = 0; i < BLOCKS; i++) {
      const x = (i - (BLOCKS - 1) / 2) * PITCH;
      box('dark', [x, 1.0, z], [PITCH - DECK * 2, 0.09, 0.12]);
      box('neon', [x, 0.12, z], [PITCH - DECK * 2, 0.06, 0.1]);
    }
  }
  for (const x of STREETS) {
    for (const side of [-1, 1]) {
      box('concrete', [x + side * (DECK + 0.15), 0.1, middle], [0.5, 1.9, width]);
      box('neon', [x + side * (DECK + 0.15), 1.07, middle], [0.15, 0.08, width]);
    }
    box('dark', [x, -0.62, middle], [DECK * 2, 1.2, width]);
  }
  const STEP = 4;
  for (let along = 0; along < RAIL_LENGTH; along += STEP) {
    const { x, z, turn } = railAt(along + STEP / 2);
    box('concrete', [x, RAIL.height - 0.55, z], [1.5, 0.9, STEP + 0.4], turn);
    box('neon', [x, RAIL.height - 1.02, z], [0.16, 0.07, STEP + 0.1], turn);
    // A pillar now and then, in the middle of the street; none in the river.
    if (Math.round(along / STEP) % 5 === 0 && !(z > RIVER.from && z < RIVER.to)) box('concrete', [x, (RAIL.height - 1) / 2, z], [1.0, RAIL.height - 1, 1.0], turn);
  }
  const unit = new THREE.BoxGeometry(1, 1, 1);
  for (const role of new Set(boxes.map((b) => b.role))) {
    const of = boxes.filter((b) => b.role === role);
    const mesh = new THREE.InstancedMesh(unit, materials.of(role), of.length);
    of.forEach((b, i) => mesh.setMatrixAt(i, placed(matrix, ...b.at, b.turn, b.size)));
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }

  const lamps = plan.props.filter((p) => p.piece === 'street_lamp');
  const pools = lightPools(stage, lamps.length);
  lamps.forEach((lamp, i) => pools.setMatrixAt(i, placed(matrix, lamp.x + Math.sin(lamp.turn) * 1.9, KERB + 0.015, lamp.z + Math.cos(lamp.turn) * 1.9, 0, [8, 1, 8])));
  const light = pools.material as THREE.MeshBasicMaterial;
  light.color.set('#ffbe78');
  return { setNight: (night) => (light.opacity = Math.max(0, night - 0.15) * 0.33) };
}
