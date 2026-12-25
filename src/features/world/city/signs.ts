import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import type { Sign } from '../../../lib/world/city/plan';
import type { Shared } from './pieces';
import { placed } from './pieces';

/**
 * The signs: shop signs in the language being learned, and big screens with
 * the subject's topics. All words go in one texture, so all signs are one draw.
 */

const ATLAS = 2048;
const SHAPES = { tall: [128, 512], wide: [512, 128], big: [512, 256] } as const;
type Shape = keyof typeof SHAPES;
const FONT = 'Poppins, "Noto Sans CJK JP", "Noto Sans JP", "Noto Sans CJK KR", "Noto Sans CJK SC", "Noto Sans Arabic", "Noto Sans Devanagari", sans-serif';

/** A word, or a topic of a few, on at most three lines that fit. */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, shape: Shape): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (shape === 'tall') {
    const letters = [...text].slice(0, 6);
    const step = (h - 48) / Math.max(4, letters.length);
    g.font = `600 ${Math.min(step * 0.85, w * 0.68)}px ${FONT}`;
    letters.forEach((letter, i) => g.fillText(letter, w / 2, h / 2 + (i - (letters.length - 1) / 2) * step));
  } else {
    for (let size = shape === 'big' ? 76 : 72; size >= 20; size -= 4) {
      g.font = `600 ${size}px ${FONT}`;
      const pieces = text.includes(' ') ? text.split(' ').map((word) => `${word} `) : [...text];
      const lines: string[] = [];
      let line = '';
      for (const piece of pieces) {
        if (line && g.measureText((line + piece).trim()).width > w - 56) {
          lines.push(line.trim());
          line = '';
        }
        line += piece;
      }
      lines.push(line.trim());
      const fits = lines.length <= (shape === 'big' ? 3 : 1) && lines.length * size * 1.2 <= h - 16 && lines.every((l) => g.measureText(l).width <= w - 40);
      if (fits || size === 20) {
        lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.2, w - 36));
        break;
      }
    }
  }
  g.restore();
}

const VERTEX = /* glsl */ `
attribute vec4 aRect;
attribute vec3 aColour;
attribute vec2 aSize;
varying vec2 vUv, vInAtlas, vSize;
varying vec3 vColour;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vInAtlas = aRect.xy + uv * aRect.zw;
  vColour = aColour;
  vSize = aSize;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D atlas;
uniform float night, time;
varying vec2 vUv, vInAtlas, vSize;
varying vec3 vColour;
#include <fog_pars_fragment>
void main() {
  float text = texture2D(atlas, vInAtlas).a;
  vec2 edge = min(vUv, 1.0 - vUv) * vSize;
  float frame = 1.0 - step(0.12, min(edge.x, edge.y));
  vec3 board = mix(vColour * 0.16 + 0.015, vColour * 0.07, vUv.y);
  board += vColour * 0.12 * smoothstep(0.9, 1.0, sin((vUv.x + vUv.y * 0.3) * 3.0 - time * 1.4 + vSize.x));
  float shine = mix(0.95, 2.3, night);
  vec3 colour = board * (0.6 + night) + vColour * frame * shine;
  colour = mix(colour, mix(vec3(1.0), vColour, 0.38) * shine, text);
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function addSigns(stage: Stage, shared: Shared, signs: Sign[], words: string[], topics: string[]): void {
  if (!signs.length || !words.length) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const g = canvas.getContext('2d')!;
  const rects = new Map<string, [number, number, number, number]>();
  // Tall ones first, so the shelves are even.
  const rank = { tall: 0, big: 1, wide: 2 };
  const wanted = signs
    .map((sign) => {
      const shape: Shape = sign.h > sign.w ? 'tall' : sign.w / sign.h < 3.7 ? 'big' : 'wide';
      const from = sign.topic && topics.length ? topics : words;
      const text = from[sign.word % from.length];
      return { sign, shape, text, key: `${shape}:${text}` };
    })
    .sort((a, b) => rank[a.shape] - rank[b.shape]);
  let [x, y, shelf] = [0, 0, 0];
  for (const { shape, text, key } of wanted) {
    if (rects.has(key)) continue;
    const [w, h] = SHAPES[shape];
    if (x + w > ATLAS) [x, y, shelf] = [0, y + shelf, 0];
    if (y + h > ATLAS) continue;
    write(g, text, x, y, w, h, shape);
    rects.set(key, [x / ATLAS, 1 - (y + h) / ATLAS, w / ATLAS, h / ATLAS]);
    x += w;
    shelf = Math.max(shelf, h);
  }

  const shown = wanted.filter(({ key }) => rects.has(key));
  const geometry = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(geometry, undefined, shown.length);
  const rect = new Float32Array(shown.length * 4);
  const colours = new Float32Array(shown.length * 3);
  const sizes = new Float32Array(shown.length * 2);
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  shown.forEach(({ sign, key }, i) => {
    mesh.setMatrixAt(i, placed(matrix, sign.x, sign.y, sign.z, sign.turn, [sign.w, sign.h, 1]));
    rect.set(rects.get(key)!, i * 4);
    colour.set(sign.colour).toArray(colours, i * 3);
    sizes.set([sign.w, sign.h], i * 2);
  });
  geometry.setAttribute('aRect', new THREE.InstancedBufferAttribute(rect, 4));
  geometry.setAttribute('aColour', new THREE.InstancedBufferAttribute(colours, 3));
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 2));
  const atlas = stage.track(new THREE.CanvasTexture(canvas));
  atlas.anisotropy = 4;
  mesh.material = new THREE.ShaderMaterial({
    fog: true,
    side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), atlas: { value: atlas }, night: shared.night, time: shared.time },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  stage.scene.add(mesh);
}
