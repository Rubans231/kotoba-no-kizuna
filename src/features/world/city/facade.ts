import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import type { Building, Skybridge } from '../../../lib/world/city/plan';
import type { Facade } from '../../../lib/world/city/styles';
import { placed } from './pieces';
import type { Materials, Pieces, Shared } from './pieces';

/**
 * The buildings: the kit's bodies, stretched and drawn as instances, their
 * windows painted by the shader from each wall's UVs (round it, up it). So a
 * hundred floors cost what a box does. Shops along the ground, rooms that
 * light up one by one as it gets dark, glass that reflects the sky.
 */

const KINDS: Facade[] = ['glass', 'office', 'homes', 'classic', 'ribbon'];

const VERTEX_HEAD = /* glsl */ `
attribute vec4 aWall;
attribute vec3 aColour;
attribute vec3 aAccent;
varying vec2 vCell;
// Not interpolated: the hashes of it must be the same all over a building.
flat varying vec4 vWall;
flat varying vec3 vColour;
flat varying vec3 vAccent;
varying float vHigh;`;

const VERTEX_BODY = /* glsl */ `
vCell = uv * aWall.xy;
// glTF counts v downwards; the floors are counted up from the street.
vCell.y = (1.0 - uv.y) * aWall.y;
vWall = aWall;
vColour = aColour;
vAccent = aAccent;
vHigh = (instanceMatrix * vec4(position, 1.0)).y;`;

const FRAGMENT_HEAD = /* glsl */ `
uniform float uNight;
varying vec2 vCell;
flat varying vec4 vWall;
flat varying vec3 vColour;
flat varying vec3 vAccent;
varying float vHigh;
float cityHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float span(float x, float width, float a, float b) { return clamp((x - a) / width + 0.5, 0.0, 1.0) * clamp((b - x) / width + 0.5, 0.0, 1.0); }`;

const FRAGMENT_COLOUR = /* glsl */ `
vec2 cell = fract(vCell);
vec2 id = floor(vCell);
vec2 blur = max(fwidth(vCell), vec2(0.0001));
float kind = floor(vWall.z + 0.5);
vec4 pane = vec4(0.05, 0.95, 0.06, 0.94);                      // curtain glass
if (kind == 1.0) pane = vec4(0.16, 0.84, 0.26, 0.86);          // offices
else if (kind == 2.0) pane = vec4(0.14, 0.86, 0.3, 0.84);      // homes
else if (kind == 3.0) pane = vec4(0.27, 0.73, 0.18, 0.82);     // classical
else if (kind == 4.0) pane = vec4(-1.0, 2.0, 0.3, 0.82);       // ribbons
bool shop = id.y < 1.0;
if (shop) pane = vec4(0.05, 0.95, 0.04, 0.74);
float arch = 0.0;
if (kind == 3.0 && !shop) { float off = (cell.x - 0.5) / 0.23; arch = 0.16 * off * off; }
float window_ = span(cell.x, blur.x, pane.x, pane.y) * span(cell.y, blur.y, pane.z, pane.w - arch);
float coverage = min(1.0, pane.y - pane.x) * (pane.w - pane.z);
float far = smoothstep(0.35, 0.8, max(blur.x, blur.y));
window_ = mix(window_, coverage, far);

vec3 wall = vColour;
vec3 glass = mix(vec3(0.025, 0.05, 0.075), vec3(0.09, 0.14, 0.19), cell.y);
if (kind == 0.0) { glass = vColour * (0.5 + 0.5 * cityHash(id + 3.0)); wall = vColour * 0.25 + 0.03; }
if (kind == 2.0 && !shop) {
  // Balconies: a pale slab, a darker rail.
  wall = mix(wall, vec3(0.9), span(cell.y, blur.y, 0.0, 0.08) * (1.0 - far));
  wall = mix(wall, wall * 0.45, span(cell.y, blur.y, 0.08, 0.26) * step(0.4, cityHash(id + 9.0)) * (1.0 - far));
}
if (kind == 3.0) wall = mix(wall, wall * 1.25, span(cell.y, blur.y, 0.92, 1.0) * (1.0 - far));
wall *= mix(0.55, 1.0, smoothstep(0.0, 14.0, vHigh)); // the shade down in the streets
diffuseColor.rgb = mix(wall, glass, window_);

float roll = cityHash(id + floor(vWall.w * 97.0));
float chance = shop ? mix(0.55, 0.95, uNight) : mix(0.01, 0.5, uNight);
float on = mix(step(roll, chance), chance, far);
vec3 bulb = mix(vec3(1.0, 0.68, 0.36), vec3(0.65, 0.82, 1.0), step(0.74, cityHash(id + 21.0)));
if (shop) bulb = mix(bulb, vAccent, 0.35);
float room = 0.45 + 0.55 * cell.y;
room *= 1.0 - 0.45 * step(cell.y, 0.45) * step(0.5, cityHash(vec2(floor(vCell.x * 4.0), id.y)));
vec3 cityGlow = bulb * on * window_ * mix(room, 0.7, far) * (shop ? mix(0.35, 1.05, uNight) : mix(0.2, 0.85, uNight));
// A band over the shops, and one round the top of every other building.
cityGlow += vAccent * (shop ? span(cell.y, blur.y, 0.82, 0.9) : 0.0) * mix(0.3, 2.0, uNight);
float crown = step(0.5, vWall.w) * span(vCell.y, blur.y, vWall.y - 0.3, vWall.y - 0.06);
cityGlow += vAccent * crown * mix(0.2, 2.6, uNight);
// Some tall ones have lit ribs up them: round a twisted tower, a helix.
float rib = step(0.82, vWall.w) * step(16.0, vWall.y) * span(fract(vCell.x / vWall.x * 4.0), max(blur.x / vWall.x * 4.0, 0.0001), 0.492, 0.508) * step(1.0, vCell.y);
cityGlow += vAccent * rib * mix(0.8, 2.0, uNight);`;

function facadeMaterial(shared: Shared): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = shared.night;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>${VERTEX_HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${FRAGMENT_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${FRAGMENT_COLOUR}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.78, 0.1, window_);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = window_ * (kind == 0.0 ? 0.75 : 0.4);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cityGlow;');
  };
  material.customProgramCacheKey = () => 'city-facade';
  return material;
}

const FLOOR_M = 3.6;
const COLUMN_M = 3.1;

export function addBuildings(stage: Stage, pieces: Pieces, materials: Materials, shared: Shared, buildings: Building[], options: { shadows: boolean }): void {
  const material = facadeMaterial(shared);
  const byBody = new Map<string, Building[]>();
  for (const building of buildings) {
    const list = byBody.get(building.body);
    if (list) list.push(building);
    else byBody.set(building.body, [building]);
  }
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  for (const [body, list] of byBody) {
    for (const { geometry, role } of pieces.get(body) ?? []) {
      let own = geometry;
      if (role === 'facade') {
        own = stage.track(geometry.clone());
        const wall = new Float32Array(list.length * 4);
        const colours = new Float32Array(list.length * 3);
        const accents = new Float32Array(list.length * 3);
        list.forEach((b, i) => {
          const round = b.body === 'body_round' || b.body === 'body_bulge';
          const around = round ? (Math.PI * (b.w + b.d)) / 2 : (b.w + b.d) * 2;
          // Whole windows to each of the four sides.
          wall.set([Math.max(2, Math.round(around / COLUMN_M / 4)) * 4, Math.max(2, Math.round(b.h / FLOOR_M)), KINDS.indexOf(b.facade), b.seed], i * 4);
          colour.set(b.colour).toArray(colours, i * 3);
          colour.set(b.accent).toArray(accents, i * 3);
        });
        own.setAttribute('aWall', new THREE.InstancedBufferAttribute(wall, 4));
        own.setAttribute('aColour', new THREE.InstancedBufferAttribute(colours, 3));
        own.setAttribute('aAccent', new THREE.InstancedBufferAttribute(accents, 3));
      }
      const mesh = new THREE.InstancedMesh(own, role === 'facade' ? material : materials.of(role), list.length);
      list.forEach((b, i) => mesh.setMatrixAt(i, placed(matrix, b.x, 0, b.z, 0, [b.w, b.h, b.d])));
      mesh.castShadow = options.shadows;
      mesh.receiveShadow = options.shadows;
      mesh.computeBoundingSphere();
      stage.scene.add(mesh);
    }
  }
}

/** Glass halls in the air, with lit edges. */
export function addBridges(stage: Stage, materials: Materials, bridges: Skybridge[]): void {
  if (!bridges.length) return;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const hall = new THREE.InstancedMesh(box, materials.of('glass'), bridges.length);
  const edge = new THREE.InstancedMesh(box, materials.of('neon'), bridges.length * 2);
  const matrix = new THREE.Matrix4();
  bridges.forEach((b, i) => {
    const turn = b.alongX ? Math.PI / 2 : 0;
    hall.setMatrixAt(i, placed(matrix, b.x, b.y, b.z, turn, [4.6, 3.6, b.length]));
    edge.setMatrixAt(i * 2, placed(matrix, b.x, b.y - 1.9, b.z, turn, [4.8, 0.2, b.length]));
    edge.setMatrixAt(i * 2 + 1, placed(matrix, b.x, b.y + 1.9, b.z, turn, [4.8, 0.2, b.length]));
  });
  hall.castShadow = true;
  stage.scene.add(hall, edge);
}
