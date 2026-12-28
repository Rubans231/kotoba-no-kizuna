import * as THREE from 'three';
import { FIGURE_ALPHA } from '../../scene3d/engine/finish';

/**
 * How the main character and the companions are drawn: as the models of anime
 * games are. Skin is soft, with a warm edge where light turns to shadow; hair
 * is shaded strand by strand, its shine running across them; cloth has a weave
 * and volume beside its clean shadows; a thin line, in the colour of what it
 * goes round, holds it together. The eyes, brows and mouth are put on the face
 * here, so that they move without a seam: the iris lies behind the lids,
 * the lashes are modelled and come down with them, and
 * the fringe is a little transparent before them. So is the turn under the jaw:
 * painted by which side the light is on.
 *
 * What needs the whole picture (a rim of light as wide everywhere, the fringe's
 * shadow on the face) is put on after it (scene3d/engine/finish.ts): the alpha
 * tells it what is a figure.
 *
 * One shader for the five materials of a model (scripts/blender/world_character.py).
 * From its vertex colours: red, the ink's width; green, how soon it falls in
 * shadow; blue, how much of the second colour (a coat's lining, the hair's ends).
 */

export type Part = 'skin' | 'face' | 'lash' | 'hair' | 'cloth';
export const PARTS: Part[] = ['skin', 'face', 'lash', 'hair', 'cloth'];

/** Drawn on the face now; 0 to 1 each. */
export interface Expression {
  /** Lids: 0 open, 1 closed. */
  blink: number;
  smile: number;
  /** The mouth open. */
  open: number;
  /** The brows: up, or down and together (below 0). */
  brows: number;
  /** Where the eyes look: to their left, and up, -1 to 1. */
  gazeX: number;
  gazeY: number;
  /** Where the lights in the eyes have swung to, in widths of the iris: the large one, and the small ones. */
  shine: { x: number; y: number };
  glints: { x: number; y: number };
  /** The large one wider (+) or taller. */
  wobble: number;
  /** How wide the pupil is, 1 as painted. */
  pupil: number;
}

export interface Textures {
  face: THREE.Texture;
  cloth: THREE.Texture;
  kinds: THREE.Texture;
}

/** Whose they are (src/data/cast.json). */
export interface Look {
  skin: string;
  lash: string;
  hair: string;
  /** The hair's second colour, at its ends. */
  ends: string;
  /** How large her eyes are (the cell each is painted in), the iris in them, how far from the middle they are, and where the lower lid is; how much higher her brows are (Face in scripts/blender/people/head.py). */
  eyes: number;
  iris: number;
  apart: number;
  lid: number;
  brows: number;
  mouth: number;
  /** Her own, instead of the city's. */
  accent?: string;
}

export interface FigureMaterials {
  surface(part: Part): THREE.ShaderMaterial;
  /** The ink line: the same shape, pushed out and turned inside out. */
  ink(part: Part): THREE.ShaderMaterial;
  /** The eyes and brows, or the lashes, once more, faintly, over the hair before them. */
  through(part: 'face' | 'lash'): THREE.ShaderMaterial;
  express(expression: Expression): void;
  /** How much of them is drawn, 0 to 1: in dots, as if seen through. */
  show(share: number): void;
}

const VERTEX = /* glsl */ `
attribute vec4 paint;
#ifdef PART_LASH
  uniform float blink;
#endif
#ifdef PART_HAIR
  attribute vec4 tangent;
  varying vec3 vAlong;
#endif
varying vec2 vAt;
varying vec3 vPaint;
varying vec3 vNormalV;
varying vec3 vViewPosition;
varying vec3 vWorld;
varying vec3 vRest;
varying vec3 vAhead;
varying vec3 vUpward;
#include <common>
#include <fog_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
void main() {
  vAt = uv;
  vPaint = paint.rgb;
  vRest = position;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #ifdef PART_LASH
    // Down with the lid, and the lashes from up to down (DOWN and STANDS in scripts/blender/people/head.py).
    transformed.y -= blink * (uv.x * 0.02 + (uv.y - 0.5) * 0.03 * 1.5);
  #endif
  #include <skinning_vertex>
  #include <project_vertex>
  vNormalV = normalize(transformedNormal);
  vAhead = vec3(0.0, 0.0, 1.0);
  vUpward = vec3(0.0, 1.0, 0.0);
  #ifdef USE_SKINNING
    // The way the head is turned, for the eyes.
    vAhead = (skinMatrix * vec4(vAhead, 0.0)).xyz;
    vUpward = (skinMatrix * vec4(vUpward, 0.0)).xyz;
  #endif
  #ifdef PART_HAIR
    // Down the strands: across the tangent, which goes from one to the next.
    vAlong = cross(normal, tangent.xyz) * tangent.w;
    #ifdef USE_SKINNING
      vAlong = (skinMatrix * vec4(vAlong, 0.0)).xyz;
    #endif
    vAlong = normalMatrix * vAlong;
  #endif
  vAhead = normalMatrix * vAhead;
  vUpward = normalMatrix * vUpward;
  #ifdef INK
    // About a pixel, however far; never thicker than a fine pen close by.
    // (three turns the normals of a back side round: out is the other way.)
    mvPosition.xyz -= vNormalV * paint.r * clamp(-mvPosition.z * 0.00052, 0.00055, 0.0055);
    gl_Position = projectionMatrix * mvPosition;
  #endif
  #ifdef THROUGH
    // As deep as if it were a hand's breadth nearer: before the fringe, behind anything else.
    vec4 nearer = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.075 / max(0.1, length(mvPosition.xyz))), 1.0);
    gl_Position.z = nearer.z / nearer.w * gl_Position.w;
  #endif
  vViewPosition = -mvPosition.xyz;
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;

/** The sheet of face.png: four cells to a row, three rows (CELLS in scripts/blender/people/head.py). */
const FACE = /* glsl */ `
uniform sampler2D features;
uniform float blink, smile, agape, brows;
uniform vec2 gaze;
// The eye's lights swing by themselves: the large one, the small ones, how far it is squashed; and how wide the pupil is.
uniform vec2 shineAt, glintsAt;
uniform float wobble, pupil;
const float EYE_X = APART, EYE_Y = 1.5510;
const vec2 EYE_CELL = vec2(0.0500, 0.0480) * EYES;
vec4 cell(float k, vec2 at) {
  vec2 inside = step(vec2(0.004), at) * step(at, vec2(0.996));
  vec2 sheet = (vec2(mod(k, 4.0), floor(k / 4.0)) + clamp(at, 0.004, 0.996)) * vec2(0.25, 1.0 / 3.0);
  vec4 c = texture2D(features, sheet);
  return vec4(c.rgb, c.a * inside.x * inside.y);
}
vec3 over(vec3 under, vec4 c) { return mix(under, c.rgb, c.a); }
vec4 above(vec4 under, vec4 c) {
  float a = c.a + under.a * (1.0 - c.a);
  return vec4(mix(under.rgb, c.rgb, a > 0.0 ? c.a / a : 0.0), a);
}
/** Metres on the face, from the front. */
vec2 onFace(vec2 at) { return vec2((at.x - 0.5) * 0.2, 1.66 - at.y * 0.2); }
/** The eyes and the brows, over whatever is under them. \`seen\`: from how far aside and below they are looked at. */
vec4 drawEyes(vec2 p, vec2 seen) {
  float s = p.x < 0.0 ? -1.0 : 1.0;
  float ax = abs(p.x);
  vec2 e = vec2(0.5 + (ax - EYE_X) / EYE_CELL.x, 0.5 + (EYE_Y - p.y) / EYE_CELL.y);
  float shut = smoothstep(0.74, 0.92, blink);
  // The lid comes down by squeezing what is above the lower one.
  vec2 lid = vec2(e.x, e.y < LOW ? LOW + (e.y - LOW) / max(0.10, 1.0 - blink) : e.y);
  vec4 white = cell(0.0, lid);
  // In layers, as a lens is: the iris a little behind the lids, the pupil behind that, the light that gathers in it over both, and what shines on top. Each shifts by itself as you go round.
  vec2 turned = gaze * vec2(0.058, 0.032) - seen * vec2(0.055, 0.035);
  vec2 flat_ = vec2(s, -1.0);
  vec2 i = (e - vec2(0.496, 0.540) - turned * flat_) / IRIS + 0.5;
  vec4 iris = cell(1.0, i);
  vec4 glow = cell(9.0, i - (glintsAt * 0.35 + seen * 0.025) * flat_);
  vec4 hole = cell(8.0, (i - 0.5 + seen * vec2(0.050, 0.035) * flat_) / pupil + 0.5);
  vec3 eye = mix(iris.rgb, glow.rgb, glow.a);
  eye = mix(eye, hole.rgb, hole.a);
  eye = mix(white.rgb, eye * mix(vec3(1.0), white.rgb, 0.62), iris.a);
  vec2 squash = vec2(1.0 + wobble, 1.0 - wobble);
  const vec2 SKY = vec2(0.350, 0.370);
  // (They are on the same side in both eyes: it is one sky.)
  vec2 own = vec2(s > 0.0 ? i.x : 1.0 - i.x, i.y);
  vec2 drift = vec2(1.0, -1.0);
  vec4 shine = cell(10.0, (own - SKY - (shineAt + seen * 0.045) * drift) / squash + SKY);
  vec4 glints = cell(11.0, own - (glintsAt + seen * 0.020) * drift);
  eye = mix(eye, glints.rgb, glints.a);
  eye = mix(eye, shine.rgb, shine.a);
  vec4 drawn = vec4(eye, white.a * (1.0 - shut));
  vec4 lashes = cell(2.0, lid), closed = cell(3.0, e);
  drawn = above(drawn, vec4(lashes.rgb, lashes.a * (1.0 - shut)));
  drawn = above(drawn, vec4(closed.rgb, closed.a * shut));
  float frown = max(0.0, -brows);
  vec2 b = vec2(0.5 + (ax - EYE_X - 0.0020) / 0.0430, 0.5 + (1.5785 + BROWS + max(0.0, brows) * 0.0050 - frown * 0.0030 + frown * (ax - 0.0370) * 0.26 - blink * 0.0012 - p.y) / 0.0400);
  vec4 browed = cell(4.0, b);
  return above(drawn, vec4(browed.rgb, browed.a * 0.92));
}
/** What of the face lies back from the light (below 0): only the turn under the jaw, and a little light on the chin. A cheek is smooth. \`lightward\`: the side the light comes from, -1 to 1. */
float bones(vec2 p, float lightward) {
  float ax = abs(p.x);
  float away = 0.5 - 0.5 * lightward * (p.x < 0.0 ? -1.0 : 1.0);
  float jaw = smoothstep(0.0, 0.020, ax * 0.70 - (p.y - 1.4620));
  float chin = exp(-pow(p.x / 0.0120, 2.0) - pow((p.y - 1.4800) / 0.0070, 2.0));
  return chin * 0.08 - jaw * mix(0.05, 0.16, away);
}
vec3 drawFace(vec3 skin, vec2 at, vec2 seen, float lightward) {
  vec2 p = onFace(at);
  float ax = abs(p.x);
  // A blush along the cheekbone; warm at the nose and round the eyes.
  float up = (ax - 0.0470) * 0.30;
  float cheek = exp(-pow((ax - 0.0480) / 0.0155, 2.0) - pow((p.y - up - 1.5270) / 0.0078, 2.0));
  vec3 c = mix(skin, vec3(1.0, 0.50, 0.45), cheek * 0.44);
  c = mix(c, vec3(1.0, 0.60, 0.54), exp(-pow(p.x / 0.0080, 2.0) - pow((p.y - 1.5240) / 0.0060, 2.0)) * 0.22);
  c = mix(c, vec3(0.94, 0.50, 0.46), exp(-pow((ax - EYE_X - 0.003) / 0.0200, 2.0) - pow((p.y - EYE_Y - 0.0040) / 0.0130, 2.0)) * 0.26);
  // Light on the cheekbone, above the blush.
  c = mix(c, vec3(1.0, 0.97, 0.94), exp(-pow((ax - 0.0560) / 0.0090, 2.0) - pow((p.y - up - 1.5375) / 0.0030, 2.0)) * 0.50);
  // The nose: its shadow is a small wedge on the side away from the light, under the tip; a touch of light on it.
  float side = lightward < 0.0 ? 1.0 : -1.0;
  float q = p.x * side;
  float wedge = smoothstep(1.5205, 1.5222, p.y) * (1.0 - smoothstep(1.5250, 1.5340, p.y)) * smoothstep(-0.0014, 0.0002, q) * (1.0 - smoothstep(0.0022, 0.0038, q + (p.y - 1.5215) * 0.26));
  c = mix(c, vec3(0.62, 0.25, 0.22), wedge * 0.72);
  c = mix(c, vec3(1.0), exp(-pow((q + 0.0012) / 0.0014, 2.0) - pow((p.y - 1.5272) / 0.0026, 2.0)) * 0.42);
  // The mouth, small and low.
  vec2 m = vec2(0.5 + p.x / (0.0560 * MOUTH), 0.5 + (1.5030 - p.y) / (0.0560 * MOUTH));
  // One mouth or the other: two at once are a smear.
  float smiles = smoothstep(0.35, 0.55, smile);
  float calm = (1.0 - smiles) * (1.0 - agape);
  vec4 calmed = cell(5.0, m), smiling = cell(6.0, m), opened = cell(7.0, m);
  c = over(c, vec4(calmed.rgb, calmed.a * calm));
  c = over(c, vec4(smiling.rgb, smiling.a * smiles * (1.0 - agape)));
  c = over(c, vec4(opened.rgb, opened.a * agape));
  // In the shadow of the fringe.
  c *= mix(vec3(1.0), vec3(0.97, 0.80, 0.80), smoothstep(1.5610, 1.5860, p.y) * 0.62);
  return over(c, drawEyes(p, seen));
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 tint, shadowTint, accent;
uniform float shownShare;
varying vec2 vAt;
varying vec3 vPaint;
varying vec3 vNormalV;
varying vec3 vViewPosition;
varying vec3 vWorld;
varying vec3 vRest;
varying vec3 vAhead;
varying vec3 vUpward;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
#endif
#ifdef PART_CLOTH
  uniform sampler2D cloth, kinds;
#endif
#if defined(PART_HAIR) || defined(PART_LASH)
  uniform vec3 tips;
#endif
#ifdef PART_HAIR
  varying vec3 vAlong;
#endif
#ifdef PART_FACE
  ${FACE}
#endif
// The tone mapping takes a little off dark colours, which makes navy black: given back before, so that what is painted is what is seen.
vec3 asSeen(vec3 c) {
  float low = min(c.r, min(c.g, c.b));
  return c + (low < 0.04 ? sqrt(max(low, 0.0) / 6.25) : low + 0.04) - low;
}
float bright(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
#ifdef PART_FACE
vec3 sunSide() {
  #if NUM_DIR_LIGHTS > 0
    return directionalLights[0].direction;
  #else
    return normalize((viewMatrix * vec4(0.3, 0.8, 0.5, 0.0)).xyz);
  #endif
}
#endif
${FIGURE_ALPHA}
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
/** Uneven along a line, smoothly. */
float uneven(float x) {
  float i = floor(x), f = fract(x);
  return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
}
/** Detail that goes before it is finer than a pixel. */
float fine(float x) { return 1.0 - smoothstep(0.25, 0.7, fwidth(x)); }
void main() {
  if (shownShare < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= shownShare) discard;
  #ifdef INK
    // No line at all, where it has no width.
    if (vPaint.r < 0.03) discard;
  #endif
  #include <logdepthbuf_fragment>
  vec3 normal = normalize(vNormalV);
  bool inner = false;
  #if !defined(INK) && (defined(PART_CLOTH) || defined(PART_HAIR))
    inner = !gl_FrontFacing;
    if (inner) normal = -normal;
  #endif
  vec3 toEye = normalize(vViewPosition);
  vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);

  // --- Its own colour, and what it is. ---
  vec3 base = tint;
  vec3 kind = vec3(0.0);
  float weave = 0.0;
  #ifdef PART_CLOTH
    base = texture2D(cloth, vAt).rgb;
    kind = texture2D(kinds, vAt).rgb;
    base = mix(base, base * accent, kind.r);
    // A twill, close by: fine slanting threads.
    float thread = (vAt.x * CLOTH_MM.x + vAt.y * CLOTH_MM.y) * 0.55;
    weave = (abs(fract(thread) - 0.5) * 4.0 - 1.0) * fine(thread) * (1.0 - kind.b) * (1.0 - kind.g);
    base *= 1.0 + weave * 0.028;
    if (inner) {
      base = mix(base * 0.50, accent * 0.72, vPaint.b);
      kind = vec3(0.0);
    }
    // Sheer (half lined: her stockings): the skin shows where it is looked at straight, and the yarn closes where it turns away.
    float sheer = inner ? 0.0 : 1.0 - smoothstep(0.02, 0.12, abs(vPaint.b - 0.5));
    float through_ = saturate(dot(normal, toEye));
    base = mix(base, mix(base * vec3(0.60, 0.50, 0.48), mix(base, tint * vec3(1.0, 0.86, 0.78), 0.24), smoothstep(0.15, 0.95, through_)), sheer);
  #endif
  #ifdef PART_HAIR
    // Strands: some lighter, some darker, from the root to the tip; and finer ones among them.
    float strand = vAt.x * 620.0 + vAt.y * 2.0;
    float broad = uneven(vAt.x * 150.0 + vAt.y * 0.6);
    float hairs = mix(0.5, uneven(strand), fine(strand));
    float down = smoothstep(0.0, 1.0, vAt.y);
    base = mix(tint * mix(0.74, 1.10, smoothstep(0.02, 0.55, down)), tips, saturate(vPaint.b * smoothstep(0.42, 0.98, down + (broad - 0.5) * 0.09)));
    // (Soft: large shapes with a few strands in them, and not a comb.)
    base *= 0.92 + broad * 0.09 + hairs * 0.07;
    if (inner) base *= 0.52;
  #endif
  #ifdef PART_LASH
    base = mix(tint, tips, vPaint.b);
    #ifdef THROUGH
      float shown = THROUGH_EYES * smoothstep(0.45, 0.75, dot(toEye, normalize(vAhead)));
      if (shown < 0.01) discard;
    #endif
  #endif
  #ifdef PART_FACE
    // Seen from aside, in the face's own directions.
    vec3 ahead = normalize(vAhead), upward = normalize(vUpward);
    vec3 aside = cross(upward, ahead);
    vec2 seen = clamp(vec2(dot(toEye, aside), dot(toEye, upward)), -0.9, 0.9);
    #ifdef THROUGH
      // The fringe is a little transparent before the eyes: the face once more over it, round them, and what is drawn there clearer.
      vec2 p = onFace(vAt);
      vec2 off = (vec2(abs(p.x), p.y) - vec2(EYE_X + 0.001, EYE_Y + 0.004)) / vec2(0.0340, 0.0330);
      float shown = (1.0 - smoothstep(0.25, 1.0, length(off))) * mix(THROUGH, THROUGH_EYES, drawEyes(p, seen).a);
      // Only from before the face, and not where it turns away.
      shown *= step(0.02, vRest.z) * smoothstep(0.45, 0.75, dot(toEye, ahead)) * smoothstep(0.15, 0.45, dot(normal, toEye));
      if (shown < 0.01) discard;
    #endif
    // Which side of the face the light is on; shallow light from straight ahead is on neither.
    float lightward = clamp(dot(sunSide(), aside) * 1.6, -1.0, 1.0);
    // It is painted from the front, through the head: not on the back of it.
    float front_ = smoothstep(0.0, 0.02, vRest.z);
    base = mix(tint, drawFace(tint, vAt, seen, lightward), front_);
    float carved = bones(onFace(vAt), lightward) * front_;
  #endif

  // --- The light: all the lamps there are. ---
  vec3 ambient = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    ambient += getHemisphereLightIrradiance(hemisphereLights[0], mix(normal, up, 0.5));
  #endif
  vec3 lamps = vec3(0.0);
  vec3 strongest = vec3(0.0);
  vec3 toLight = normalize((viewMatrix * vec4(0.3, 0.8, 0.5, 0.0)).xyz);
  float open = 1.0;
  #if NUM_DIR_LIGHTS > 0
  {
    toLight = directionalLights[0].direction;
    vec3 sun = directionalLights[0].color;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      // What the city casts on them, not what they cast on themselves: looked up from in front, towards the sun.
      vec3 sunward = transformNormalByInverseViewMatrix(toLight, viewMatrix);
      DirectionalLightShadow map = directionalLightShadows[0];
      open = getShadow(directionalShadowMap[0], map.shadowMapSize, map.shadowIntensity, map.shadowBias, map.shadowRadius, directionalShadowMatrix[0] * vec4(vWorld + sunward * 0.65, 1.0));
    #endif
    strongest = sun;
  }
  #endif
  #if NUM_POINT_LIGHTS > 0
    PointLight lamp;
    IncidentLight falls;
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_POINT_LIGHTS; i ++) {
      lamp = pointLights[i];
      getPointLightInfo(lamp, -vViewPosition, falls);
      lamps += falls.color * smoothstep(-0.25, 0.65, dot(normal, falls.direction));
    }
    #pragma unroll_loop_end
  #endif
  vec3 way = toLight;
  #ifdef PART_FACE
    // A face is lit as a portrait is: from the side of the sun, but always some from where it is looked at, never from straight above.
    way = normalize(toLight - up * dot(toLight, up) * 0.80 + toEye * 0.55);
  #endif
  float facing = dot(normal, way);
  float shade = (vPaint.g - 0.5) * 2.7;
  // A clean edge, and beside it the roundness of the thing.
  float edge = EDGE + fwidth(facing) * 0.5;
  #ifdef PART_FACE
    // The hollows of a face have a softer edge than the shadow on it.
    edge += min(0.0, carved) * -0.45;
    shade += carved;
  #endif
  float crisp = smoothstep(TURN - edge, TURN + edge, facing + shade);
  float round_ = smoothstep(-0.55, 0.95, facing + shade * 0.7);
  float lit = mix(crisp, round_, ROUND) * mix(0.62, 1.0, open);

  // How bright it is here, kept where colours stay themselves: never blown out by day, never lost at night.
  vec3 full = (ambient + strongest + lamps) * RECIPROCAL_PI;
  vec3 dim = (ambient + strongest * 0.52 + lamps * 0.85) * RECIPROCAL_PI;
  float level = bright(full);
  float scale = clamp(level, 0.84, 1.03) / max(level, 0.001);
  full = mix(vec3(bright(full)), full, TINTED) * scale;
  dim = mix(vec3(bright(dim)), dim, TINTED * 1.3) * scale;
  #ifdef INK
    #ifdef PART_CLOTH
      vec3 line = mix(base * base * 0.55, vec3(0.030, 0.026, 0.055), 0.40);
    #else
      vec3 line = shadowTint;
    #endif
    gl_FragColor = vec4(line * (full * 0.6 + 0.4), figureAlpha(4.0, length(vViewPosition)));
  #else
    // The dark side is a colour of its own, not less light.
    vec3 colour = base * mix(max(dim, full * 0.66) * shadowTint, full, lit);
    float across = 1.0 - saturate(dot(normal, toEye));
    vec3 halfway = normalize(toLight + toEye);
    #if defined(PART_SKIN) || defined(PART_FACE)
      // Light goes into skin and comes out red where it ends.
      float turn = exp(-pow((facing + shade - TURN) / 0.20, 2.0));
      colour += base * vec3(0.30, 0.055, 0.030) * turn * full * 0.42;
      colour += base * vec3(0.22, 0.07, 0.05) * pow(across, 3.0) * full * 0.55;
    #endif
    #ifdef PART_FACE
      // The chin's shadow on the neck, deep and warm, in any light: it draws the jaw.
      colour *= mix(vec3(1.0), vec3(0.84, 0.65, 0.66), smoothstep(0.46, 0.20, vPaint.g));
      // The bones are seen in full light too, as warm half tones.
      colour *= mix(vec3(1.0), vec3(0.90, 0.66, 0.62), saturate(-carved * 1.15));
    #endif
    #ifdef PART_SKIN
      colour += vec3(0.10) * smoothstep(0.86, 0.98, dot(normal, halfway)) * full * lit;
    #endif
    #ifdef PART_HAIR
      vec3 along = dot(vAlong, vAlong) > 1e-6 ? normalize(vAlong) : up;
      along = normalize(along - normal * dot(along, normal));
      // The shine lies across them: one band near the crown's turn, that follows the eye, and a wider one in the hair's own colour.
      vec3 lampward = normalize(mix(toLight, normalize(up * 1.25 + toEye), 0.72));
      vec3 between = normalize(lampward + toEye);
      float jitter = (broad - 0.5) * 0.10 + (hairs - 0.5) * 0.12;
      float first = dot(normalize(along + normal * (0.06 + jitter)), between);
      float second = dot(normalize(along + normal * (-0.14 + jitter * 1.4)), between);
      float shine = pow(sqrt(max(0.0, 1.0 - first * first)), 170.0);
      float sheen = pow(sqrt(max(0.0, 1.0 - second * second)), 34.0);
      float front = smoothstep(0.05, 0.55, dot(normal, toEye)) * (inner ? 0.0 : 1.0) * mix(0.45, 1.0, lit) * smoothstep(0.40, 0.50, vPaint.g);
      shine = smoothstep(0.10, 0.95, shine) * (0.35 + hairs * 0.75);
      colour += (base * 0.9 + vec3(0.16, 0.17, 0.20)) * shine * front * full * 0.40;
      colour += base * sheen * front * full * 0.42;
      // Light through thin ends.
      colour += mix(base, tips, 0.4) * pow(saturate(dot(-toLight, toEye)), 3.0) * smoothstep(0.5, 1.0, vAt.y) * strongest * 0.20;
    #endif
    #ifdef PART_CLOTH
      // A soft gleam on the cloth's folds; metal: a bright band and a dark one, as it turns.
      float gloss = dot(normal, halfway);
      colour += (base * 0.5 + 0.10) * pow(saturate(gloss), 18.0) * full * lit * 0.26 * (1.0 + weave * 0.35) * (inner ? 0.0 : 1.0);
      // A long soft light down a stocking.
      colour += (base * 0.6 + 0.05) * smoothstep(0.70, 0.96, gloss) * sheer * full * mix(0.35, 1.0, lit) * 0.30;
      float gleam = smoothstep(0.74, 0.88, gloss) + smoothstep(0.34, 0.16, abs(normal.y + 0.15)) * 0.38;
      colour = mix(colour, base * (0.46 + gleam * 1.05) * full + vec3(0.40, 0.36, 0.28) * smoothstep(0.92, 0.965, gloss) * full, kind.b);
      colour += (accent * 1.1 + 0.22) * kind.g;
    #endif
    // A rim of light where the body turns away, most on the side of the sun and of the sky.
    float rim = smoothstep(RIM, 1.0, across) * (0.30 + 0.70 * smoothstep(-0.35, 0.5, dot(normal, toLight))) * mix(0.45, 1.0, open);
    // Not on what turns away within a pixel or two (a finger from afar): there it is only specks.
    rim *= (1.0 - smoothstep(0.10, 0.32, fwidth(across))) * (inner ? 0.0 : 1.0);
    colour += rim * RIM_POWER * (base * 0.7 + 0.08) * (strongest * 0.30 + ambient * 0.28);
    #ifdef THROUGH
      gl_FragColor = vec4(colour, shown);
    #else
      #if defined(PART_HAIR)
        const float PART = 2.0;
      #elif defined(PART_CLOTH)
        const float PART = 3.0;
      #else
        const float PART = 1.0;
      #endif
      gl_FragColor = vec4(colour, figureAlpha(PART, length(vViewPosition)));
    #endif
  #endif
  gl_FragColor.rgb = asSeen(gl_FragColor.rgb);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** How each part takes the light: its shadow's colour, its line's; where light turns to shadow, how softly, how round beside it; its rim; and how much of the light's colour it takes. */
const PART_LOOKS: Record<Part, { shadow: [number, number, number]; ink: string; turn: number; edge: number; round: number; rim: number; rimPower: number; tinted: number }> = {
  skin: { shadow: [0.99, 0.77, 0.74], ink: '#93504d', turn: 0.04, edge: 0.16, round: 0.45, rim: 0.62, rimPower: 0.5, tinted: 0.2 },
  face: { shadow: [1.0, 0.82, 0.79], ink: '#93504d', turn: -0.1, edge: 0.1, round: 0.35, rim: 0.8, rimPower: 0.25, tinted: 0.2 },
  lash: { shadow: [0.8, 0.74, 0.84], ink: '#1a1c36', turn: 0.0, edge: 0.3, round: 1, rim: 0.95, rimPower: 0, tinted: 0.2 },
  hair: { shadow: [0.7, 0.66, 0.84], ink: '#1a1c36', turn: 0.04, edge: 0.14, round: 0.5, rim: 0.62, rimPower: 0.9, tinted: 0.32 },
  cloth: { shadow: [0.74, 0.71, 0.9], ink: '#14152a', turn: 0.05, edge: 0.06, round: 0.42, rim: 0.6, rimPower: 0.9, tinted: 0.38 },
};
/** How much of the skin round the eyes, and of the eyes themselves, shows through the hair before them. */
const THROUGH_HAIR = { skin: 0.30, eyes: 0.62 };

/** A line in the colour of what it goes round, dark. */
const inkOf = (colour: string, depth = 0.3) => new THREE.Color(colour).multiplyScalar(depth).lerp(new THREE.Color('#1c1030'), 0.35);

/** What a lash is where light falls on it: in the colour of her hair, if that is dark enough. */
function lashLight({ lash, hair }: Look): THREE.Color {
  const light = new THREE.Color(lash).lerp(new THREE.Color(hair), 0.75);
  const { l } = light.getHSL({ h: 0, s: 0, l: 0 });
  return l < 0.3 ? light : new THREE.Color(lash).multiplyScalar(2.2);
}

export function makeFigureMaterials(textures: Textures, look: Look, accent: string): FigureMaterials {
  const drawn = { features: { value: textures.face }, blink: { value: 0 }, smile: { value: 0 }, agape: { value: 0 }, brows: { value: 0 }, gaze: { value: new THREE.Vector2() }, shineAt: { value: new THREE.Vector2() }, glintsAt: { value: new THREE.Vector2() }, wobble: { value: 0 }, pupil: { value: 1 } };
  const { width, height } = textures.cloth.image as { width: number; height: number };
  const shown = { value: 1 };
  const make = (part: Part, drawing: 'surface' | 'ink' | 'through') => {
    const how = PART_LOOKS[part];
    const ink = drawing === 'ink';
    const n = (value: number) => value.toFixed(4);
    // Cloth, hair and lashes are seen from both sides; a face has a fold under the jaw.
    const bothSides = part !== 'skin' && drawing === 'surface';
    const material = new THREE.ShaderMaterial({
      name: `figure-${part}-${drawing}`,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      lights: true,
      fog: true,
      side: ink ? THREE.BackSide : bothSides || part === 'lash' ? THREE.DoubleSide : THREE.FrontSide,
      defines: {
        [`PART_${part.toUpperCase()}`]: '', TURN: n(how.turn), EDGE: n(how.edge), ROUND: n(how.round), RIM: n(how.rim), RIM_POWER: n(how.rimPower), TINTED: n(how.tinted), EYES: n(look.eyes), IRIS: n(look.iris), APART: n(look.apart), LOW: n(look.lid), BROWS: n(look.brows), MOUTH: n(look.mouth),
        CLOTH_MM: `vec2(${n(width)}, ${n(height)})`, ...(ink && { INK: '' }), ...(drawing === 'through' && { THROUGH: n(THROUGH_HAIR.skin), THROUGH_EYES: n(THROUGH_HAIR.eyes) }),
      },
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        tint: { value: new THREE.Color(part === 'hair' ? look.hair : part === 'lash' ? look.lash : look.skin) },
        // Of a line it is the colour itself.
        shadowTint: { value: ink ? (part === 'hair' ? inkOf(look.hair, new THREE.Color(look.hair).g > 0.4 ? 0.16 : 0.3) : new THREE.Color(how.ink)) : new THREE.Color(...how.shadow) },
        accent: { value: new THREE.Color(look.accent ?? accent) },
        tips: { value: part === 'lash' ? lashLight(look) : new THREE.Color(look.ends) },
        cloth: { value: textures.cloth },
        kinds: { value: textures.kinds },
        shownShare: shown,
      },
    });
    if (drawing === 'through') {
      material.transparent = true;
      // The alpha under it says what it is (FIGURE_ALPHA): left as it is.
      material.blending = THREE.CustomBlending;
      material.blendSrc = THREE.SrcAlphaFactor;
      material.blendDst = THREE.OneMinusSrcAlphaFactor;
      material.blendSrcAlpha = THREE.ZeroFactor;
      material.blendDstAlpha = THREE.OneFactor;
      material.depthWrite = false;
    }
    // Shared, not copied: one face, whichever material draws it.
    if (part === 'face') Object.assign(material.uniforms, drawn);
    if (part === 'lash') material.uniforms.blink = drawn.blink;
    return material;
  };
  return {
    surface: (part) => make(part, 'surface'),
    ink: (part) => make(part, 'ink'),
    through: (part) => make(part, 'through'),
    show: (share) => void (shown.value = share),
    express({ blink, smile, open, brows, gazeX, gazeY, shine, glints, wobble, pupil }) {
      drawn.blink.value = blink;
      drawn.smile.value = smile;
      drawn.agape.value = open;
      drawn.brows.value = brows;
      drawn.gaze.value.set(gazeX, gazeY);
      drawn.shineAt.value.set(shine.x, shine.y);
      drawn.glintsAt.value.set(glints.x, glints.y);
      drawn.wobble.value = wobble;
      drawn.pupil.value = pupil;
    },
  };
}
