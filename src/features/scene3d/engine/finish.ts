import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * What is done to a picture with anime figures in it, after it is drawn:
 *
 * - `FigurePass`, on the light itself, before the bloom: a rim of light as wide
 *   everywhere, along every edge of a figure that faces the sun, and a thinner
 *   one of the sky's on the other; and the shadow the fringe casts on the face.
 *   It finds them by what a figure writes into the alpha (`FIGURE_ALPHA`).
 * - `GradePass`, on the finished colours: light that spreads softly from what is
 *   bright, as through a filter on the lens; the hour's colours in the shadows
 *   and in the light; a little more colour and contrast, and darker corners.
 */

export interface Finish {
  /** Towards the sun, in the world. */
  toSun: THREE.Vector3;
  sun: THREE.Color;
  sky: THREE.Color;
  /** How bright the rim is. */
  rim: number;
  /** What is added to the shadows and the lights (about 0: nothing). */
  shadows: THREE.Color;
  lights: THREE.Color;
  contrast: number;
  colour: number;
  /** How much of what is bright spreads. */
  glow: number;
  vignette: number;
}

/** As far away as a figure is finished, m. */
const FAR = 12;

/**
 * GLSL: the alpha of a figure's pixel, below 0 as nothing else's is: glows and
 * smoke before it can only bring it up, to where it counts for nothing.
 * `part`: 1 skin, 2 hair, 3 cloth, 4 a line. Its distance is the fraction.
 */
export const FIGURE_ALPHA = /* glsl */ `
float figureAlpha(float part, float away) { return -(part + min(away / ${FAR.toFixed(1)}, 1.0) * 0.9); }`;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FIGURE = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 texel;
uniform vec3 toSun, sun, sky;
uniform float scale, rim;
varying vec2 vUv;
float partOf(float a) { return floor(-a + 0.001); }
float awayOf(float a) { return fract(-a) / 0.9 * ${FAR.toFixed(1)}; }
/** How far that way the figure ends, or something further back of it begins: 1 at its edge. */
float ends(vec2 off, float away) {
  float a = texture2D(tDiffuse, vUv + off * texel).a;
  return a > -0.75 ? 1.0 : smoothstep(0.10, 0.22, awayOf(a) - away);
}
/** Twice: a pixel that is half one part and half another says nothing true, but the one after it does. */
float edge(vec2 way, float wide, float away) { return min(ends(way * wide, away), ends(way * (wide + 1.8), away)); }
void main() {
  vec4 here = texture2D(tDiffuse, vUv);
  vec3 colour = here.rgb;
  if (here.a < -0.95) {
    float part = partOf(here.a);
    float away = max(0.3, awayOf(here.a));
    // Pixels to a metre, there.
    float metre = scale / away;
    float near = smoothstep(70.0, 190.0, metre) * (1.0 - smoothstep(${(FAR * 0.8).toFixed(1)}, ${(FAR * 0.98).toFixed(1)}, away));
    if (near > 0.0) {
      vec2 way = normalize(toSun.xy + vec2(0.0, 0.001));
      if (part < 3.5) {
        float wide = clamp(metre * 0.0075, 1.6, 9.0);
        // Less when the sun is behind the camera: then it shines on the whole front.
        float behind = mix(0.45, 1.0, smoothstep(0.5, -0.4, toSun.z));
        float lit = (edge(way, wide, away) + edge(way, wide * 0.55, away)) * 0.5 * behind;
        float dim = edge(-way, wide * 0.6, away) * 0.30;
        float skin = part < 1.5 ? 0.55 : 1.0;
        colour += (colour * 0.85 + 0.05) * (sun * lit + sky * dim) * rim * near * skin;
      }
      if (part < 1.5) {
        // The fringe's shadow: hair a little nearer, a finger's breadth up towards the light.
        vec2 up = normalize(vec2(toSun.x * 0.7, max(0.55, toSun.y))) * metre * 0.0135;
        float covered = 0.0;
        for (int k = 0; k < 4; k++) {
          float a = texture2D(tDiffuse, vUv + up * (0.55 + 0.15 * float(k)) * texel).a;
          covered += a < -0.95 && partOf(a) == 2.0 && awayOf(a) < away + 0.03 ? 0.25 : 0.0;
        }
        colour *= mix(vec3(1.0), vec3(0.88, 0.69, 0.71), covered * near);
      }
    }
  }
  gl_FragColor = vec4(colour, 1.0);
}`;

const GRADE = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 texel;
uniform vec3 shadows, lights;
uniform float contrast, colour, glow, vignette;
varying vec2 vUv;
float bright(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  // What is bright round here, in a spiral.
  vec3 spread = vec3(0.0);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
  float reach = 0.016 / texel.y;
  for (int k = 0; k < 12; k++) {
    float r = sqrt((float(k) + 0.5) / 12.0);
    float a = float(k) * 2.39996 + turn;
    vec3 s = texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * reach * texel).rgb;
    spread += s * smoothstep(0.72, 1.0, bright(s));
  }
  c = 1.0 - (1.0 - c) * (1.0 - spread / 12.0 * glow);
  float l = bright(c);
  c += shadows * (1.0 - smoothstep(0.0, 0.55, l)) + lights * smoothstep(0.45, 1.0, l);
  // An S, that leaves black and white where they are.
  c = clamp(c, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
  l = bright(c);
  // More where there is little.
  float full = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1.0 + colour * (1.0 - full));
  vec2 out_ = (vUv - 0.5) * vec2(1.05, 0.95);
  c *= 1.0 - vignette * smoothstep(0.20, 0.62, dot(out_, out_) * 1.6);
  // Skies without steps.
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

const pass = (name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new ShaderPass(new THREE.ShaderMaterial({ name, vertexShader: VERTEX, fragmentShader, uniforms: { tDiffuse: { value: null }, texel: { value: new THREE.Vector2(1, 1) }, ...uniforms }, depthTest: false, depthWrite: false }));

/** Both passes: the first goes right after the scene, the second last. Off until there is a look. */
export function makeFinish(camera: THREE.PerspectiveCamera) {
  const figures = pass('figures', FIGURE, { toSun: { value: new THREE.Vector3(0, 1, 0) }, sun: { value: new THREE.Color() }, sky: { value: new THREE.Color() }, scale: { value: 1 }, rim: { value: 0 } });
  const grade = pass('grade', GRADE, { shadows: { value: new THREE.Color(0) }, lights: { value: new THREE.Color(0) }, contrast: { value: 0 }, colour: { value: 0 }, glow: { value: 0 }, vignette: { value: 0 } });
  figures.enabled = grade.enabled = false;
  const toSun = new THREE.Vector3(0, 1, 0);
  let height = 1;
  return {
    figures,
    grade,
    set(look: Finish) {
      figures.enabled = grade.enabled = true;
      toSun.copy(look.toSun);
      for (const key of ['sun', 'sky'] as const) figures.uniforms[key].value.copy(look[key]);
      figures.uniforms.rim.value = look.rim;
      for (const key of ['shadows', 'lights'] as const) grade.uniforms[key].value.copy(look[key]);
      for (const key of ['contrast', 'colour', 'glow', 'vignette'] as const) grade.uniforms[key].value = look[key];
    },
    /** In pixels drawn. */
    resize(width: number, high: number) {
      height = high;
      for (const p of [figures, grade]) p.uniforms.texel.value.set(1 / width, 1 / high);
    },
    /** Before every frame: where the sun is as the camera looks. */
    update() {
      if (!figures.enabled) return;
      camera.updateMatrixWorld();
      figures.uniforms.toSun.value.copy(toSun).transformDirection(camera.matrixWorldInverse);
      figures.uniforms.scale.value = (height / 2) * camera.projectionMatrix.elements[5];
    },
    dispose() {
      for (const p of [figures, grade]) {
        p.material.dispose();
        p.dispose();
      }
    },
  };
}
