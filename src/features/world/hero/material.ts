import * as THREE from 'three';

/**
 * How the hero is drawn: as anime. Light or shadow with a clean edge between
 * them, shadows in their own colour (warm on skin, violet on cloth), a ring
 * of light on the hair, a lit rim against the sky, and an ink line in the
 * colour of what it goes round. The eyes, brows and mouth are put on the face
 * here, so that they move without a seam.
 *
 * One shader for the four materials of hero.glb (scripts/blender/world_character.py).
 * From its vertex colours: red, the ink's width; green, how soon it falls in
 * shadow; blue, how much of the second colour (the coat's lining, the hair's ends).
 */

export type Part = 'skin' | 'face' | 'hair' | 'cloth';
export const PARTS: Part[] = ['skin', 'face', 'hair', 'cloth'];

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
}

export interface HeroTextures {
  face: THREE.Texture;
  cloth: THREE.Texture;
  kinds: THREE.Texture;
}

export interface HeroMaterials {
  surface(part: Part): THREE.ShaderMaterial;
  /** The ink line: the same shape, pushed out and turned inside out. */
  ink(part: Part): THREE.ShaderMaterial;
  express(expression: Expression): void;
}

const VERTEX = /* glsl */ `
attribute vec4 paint;
varying vec2 vAt;
varying vec3 vPaint;
varying vec3 vNormalV;
varying vec3 vViewPosition;
varying vec3 vWorld;
varying vec3 vRest;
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
  #include <skinning_vertex>
  #include <project_vertex>
  vNormalV = normalize(transformedNormal);
  #ifdef INK
    // About a pixel and a half, however far; never thicker than a pen close by.
    // (three turns the normals of a back side round: out is the other way.)
    mvPosition.xyz -= vNormalV * paint.r * clamp(-mvPosition.z * 0.00085, 0.0011, 0.009);
    gl_Position = projectionMatrix * mvPosition;
  #endif
  vViewPosition = -mvPosition.xyz;
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;

/** The sheet of face.png: four cells to a row, two rows (CELLS in scripts/blender/hero/head.py). */
const FACE = /* glsl */ `
uniform sampler2D features;
uniform float blink, smile, agape, brows;
uniform vec2 gaze;
const float EYE_X = 0.0355, EYE_Y = 1.5705;
vec4 cell(float k, vec2 at) {
  vec2 inside = step(vec2(0.004), at) * step(at, vec2(0.996));
  // How it shrinks is the face's, not the cell's: no line where one ends.
  vec2 sheet = (vec2(mod(k, 4.0), floor(k / 4.0)) + clamp(at, 0.004, 0.996)) * vec2(0.25, 0.5);
  vec4 c = texture2D(features, sheet);
  return vec4(c.rgb, c.a * inside.x * inside.y);
}
vec3 over(vec3 under, vec4 c) { return mix(under, c.rgb, c.a); }
vec3 drawFace(vec3 skin, vec2 at) {
  // Metres on the face, from the front.
  vec2 p = vec2((at.x - 0.5) * 0.2, 1.66 - at.y * 0.2);
  float s = p.x < 0.0 ? -1.0 : 1.0;
  float ax = abs(p.x);
  float cheek = exp(-pow((ax - 0.047) / 0.015, 2.0) - pow((p.y - 1.5385) / 0.0075, 2.0));
  vec3 c = mix(skin, vec3(0.98, 0.50, 0.44), cheek * 0.34);
  // Three quick strokes of blush.
  float stroke = smoothstep(0.0010, 0.0004, abs(fract((ax - p.y * 0.45) / 0.0058) - 0.5) * 0.0058) * smoothstep(0.0095, 0.0080, abs(ax - 0.047)) * smoothstep(0.0032, 0.0022, abs(p.y - 1.5385));
  c = mix(c, vec3(0.80, 0.27, 0.25), stroke * 0.30);
  // The nose: a touch of shadow under its tip, and of light on it.
  c = mix(c, vec3(0.78, 0.36, 0.32), exp(-pow(p.x / 0.0034, 2.0) - pow((p.y - 1.5288) / 0.0013, 2.0)) * 0.62);
  c = mix(c, vec3(1.0), exp(-pow((p.x - 0.0008) / 0.0016, 2.0) - pow((p.y - 1.5372) / 0.0022, 2.0)) * 0.55);
  // The mouth.
  vec2 m = vec2(0.5 + p.x / 0.036, 0.5 + (1.5085 - p.y) / 0.036);
  float calm = (1.0 - smile) * (1.0 - agape);
  vec4 calmed = cell(5.0, m), smiling = cell(6.0, m), opened = cell(7.0, m);
  c = over(c, vec4(calmed.rgb, calmed.a * calm));
  c = over(c, vec4(smiling.rgb, smiling.a * smile * (1.0 - agape)));
  c = over(c, vec4(opened.rgb, opened.a * agape));
  // The eyes. The lid comes down by squeezing what is above the lower one.
  vec2 e = vec2(0.5 + (ax - EYE_X) / 0.0530, 0.5 + (EYE_Y - p.y) / 0.0530);
  float shut = smoothstep(0.72, 0.92, blink);
  const float LOW = 0.715;
  vec2 lid = vec2(e.x, e.y < LOW ? LOW + (e.y - LOW) / max(0.08, 1.0 - blink) : e.y);
  vec4 white = cell(0.0, lid);
  vec2 i = (e - vec2(0.515 + gaze.x * s * 0.045, 0.522 - gaze.y * 0.035)) / vec2(0.93, 0.93) + 0.5;
  vec4 iris = cell(1.0, i);
  vec3 eye = mix(white.rgb, iris.rgb, iris.a);
  // The lid's shadow falls over the iris too.
  eye *= mix(vec3(1.0), white.rgb, iris.a * 0.35);
  c = over(c, vec4(eye, white.a * (1.0 - shut)));
  vec4 lashes = cell(2.0, lid), closed = cell(3.0, e);
  c = over(c, vec4(lashes.rgb, lashes.a * (1.0 - shut)));
  c = over(c, vec4(closed.rgb, closed.a * shut));
  // The brows.
  float frown = max(0.0, -brows);
  vec2 b = vec2(0.5 + (ax - 0.0375) / 0.0440, 0.5 + (1.5985 + max(0.0, brows) * 0.006 - frown * 0.003 + frown * (ax - 0.0375) * 0.30 - p.y) / 0.0440);
  vec4 browed = cell(4.0, b);
  return over(c, vec4(browed.rgb, browed.a * 0.92));
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 tint, shadowTint, accent;
varying vec2 vAt;
varying vec3 vPaint;
varying vec3 vNormalV;
varying vec3 vViewPosition;
varying vec3 vWorld;
varying vec3 vRest;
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
#ifdef PART_HAIR
  uniform vec3 tips;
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
void main() {
  #include <logdepthbuf_fragment>
  vec3 normal = normalize(vNormalV);
  bool inner = false;
  #ifndef INK
    #ifdef PART_CLOTH
      inner = !gl_FrontFacing;
      if (inner) normal = -normal;
    #endif
  #endif
  vec3 toEye = normalize(vViewPosition);

  // --- Its own colour, and what it is. ---
  vec3 base = tint;
  vec3 kind = vec3(0.0);
  #ifdef PART_CLOTH
    base = texture2D(cloth, vAt).rgb;
    kind = texture2D(kinds, vAt).rgb;
    base = mix(base, base * accent, kind.r);
    if (inner) {
      base = mix(base * 0.42, accent * 0.72, vPaint.b);
      kind = vec3(0.0);
    }
  #endif
  #ifdef PART_HAIR
    base = mix(tint * mix(0.80, 1.06, smoothstep(0.0, 0.5, vAt.y)), tips, vPaint.b * smoothstep(0.45, 1.0, vAt.y));
  #endif
  #ifdef PART_FACE
    base = drawFace(tint, vAt);
  #endif
  #ifdef INK
    #ifdef PART_CLOTH
      vec3 line = mix(base * base * 0.42, vec3(0.020, 0.018, 0.042), 0.45);
    #else
      vec3 line = shadowTint;
    #endif
  #endif

  // --- The light: all the lamps there are, each lit or not. ---
  vec3 ambient = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    ambient += getHemisphereLightIrradiance(hemisphereLights[0], mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.6));
  #endif
  vec3 lamps = vec3(0.0);
  vec3 strongest = vec3(0.0);
  vec3 toLight = normalize((viewMatrix * vec4(0.3, 0.8, 0.5, 0.0)).xyz);
  float shade = vPaint.g - 0.5;
  float lit = 0.0;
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
      lamps += falls.color * smoothstep(-0.15, 0.45, dot(normal, falls.direction));
    }
    #pragma unroll_loop_end
  #endif
  vec3 way = toLight;
  #ifdef PART_FACE
    // The face is lit from the side it is turned to, never from below or straight above.
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    way = normalize(toLight - up * dot(toLight, up) * 0.72);
  #endif
  float facing = dot(normal, way);
  float edge = EDGE + fwidth(facing) * 0.5;
  // In the shade of a building the sky still lights them, so their shape stays.
  lit = smoothstep(TURN - edge, TURN + edge, facing + shade * 2.7) * mix(0.62, 1.0, open);

  // How bright it is here, kept where colours stay themselves: never blown out by day, never lost at night.
  vec3 full = (ambient + strongest + lamps) * RECIPROCAL_PI;
  vec3 dim = (ambient + strongest * 0.52 + lamps * 0.85) * RECIPROCAL_PI;
  float level = bright(full);
  float scale = clamp(level, 0.74, 1.04) / max(level, 0.001);
  full = mix(vec3(bright(full)), full, TINTED) * scale;
  dim = mix(vec3(bright(dim)), dim, TINTED * 1.3) * scale;
  // The dark side is a colour of its own, not less light.
  vec3 colour = base * mix(max(dim, full * 0.62) * shadowTint, full, lit);

  #ifdef INK
    gl_FragColor = vec4(line * (full * 0.55 + 0.45), 1.0);
  #else
    float across = 1.0 - saturate(dot(normal, toEye));
    #ifdef PART_HAIR
      // The ring of light round the head: broken lock by lock, and sliding as you look from higher or lower.
      vec3 upward = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      float slide = dot(toEye, upward);
      float lock = sin(vAt.x * 6.2832) * 0.5 + 0.5;
      float ring = 1.648 + slide * 0.035 + (lock - 0.5) * 0.010 - abs(vRest.x) * 0.10 + sin(vRest.x * 210.0 + vRest.z * 160.0) * 0.0035;
      float band = smoothstep(0.0095, 0.0060, abs(vRest.y - ring)) * smoothstep(0.30, 0.62, dot(normal, toEye));
      colour += mix(vec3(0.26, 0.36, 0.62), vec3(0.55, 0.66, 0.86), lit) * band * 0.40 * full;
      float fall = smoothstep(0.0, 0.05, 1.47 - vRest.y) * smoothstep(0.72, 0.95, lock) * smoothstep(0.5, 0.8, dot(normal, toEye));
      colour += tips * fall * 0.16 * full;
    #endif
    #ifdef PART_CLOTH
      // Metal: a bright band and a dark one, as it turns.
      vec3 halfway = normalize(toLight + toEye);
      float shine = dot(normal, halfway);
      float gleam = smoothstep(0.80, 0.86, shine) + smoothstep(0.30, 0.20, abs(normal.y + 0.15)) * 0.35;
      colour = mix(colour, base * (0.52 + gleam * 1.05) * full + vec3(0.35, 0.30, 0.20) * smoothstep(0.93, 0.96, shine) * full, kind.b);
      colour += accent * kind.g * 1.25;
    #endif
    // A rim of light where the body turns away, most on the side of the sun and of the sky.
    float rim = smoothstep(RIM, RIM + 0.10, across) * (0.35 + 0.65 * smoothstep(-0.35, 0.5, dot(normal, toLight))) * mix(0.45, 1.0, open);
    // Not on what turns away within a pixel or two (a finger from afar): there it is only specks.
    rim *= 1.0 - smoothstep(0.10, 0.32, fwidth(across));
    colour += rim * RIM_POWER * (base * 0.55 + 0.12) * (strongest * 0.30 + ambient * 0.28);
    gl_FragColor = vec4(colour, 1.0);
  #endif
  gl_FragColor.rgb = asSeen(gl_FragColor.rgb);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const SKIN = '#ffe3d3';
/** Each part's colour, its shadow's, its line's; where light turns to shadow, how softly; its rim; and how much of the light's colour it takes. */
const LOOKS: Record<Part, { tint: string; shadow: [number, number, number]; ink: string; turn: number; edge: number; rim: number; rimPower: number; tinted: number }> = {
  skin: { tint: SKIN, shadow: [1.0, 0.73, 0.70], ink: '#7c3b3c', turn: 0.08, edge: 0.05, rim: 0.70, rimPower: 0.55, tinted: 0.24 },
  face: { tint: SKIN, shadow: [1.0, 0.73, 0.70], ink: '#7c3b3c', turn: -0.02, edge: 0.025, rim: 0.84, rimPower: 0.35, tinted: 0.24 },
  hair: { tint: '#3c4880', shadow: [0.66, 0.62, 0.86], ink: '#12152c', turn: 0.10, edge: 0.05, rim: 0.66, rimPower: 1.1, tinted: 0.36 },
  cloth: { tint: '#ffffff', shadow: [0.80, 0.76, 0.95], ink: '#14152a', turn: 0.06, edge: 0.030, rim: 0.70, rimPower: 0.9, tinted: 0.42 },
};

export function makeHeroMaterials(textures: HeroTextures, accent: string): HeroMaterials {
  const drawn = { features: { value: textures.face }, blink: { value: 0 }, smile: { value: 0 }, agape: { value: 0 }, brows: { value: 0 }, gaze: { value: new THREE.Vector2() } };
  const make = (part: Part, ink: boolean) => {
    const look = LOOKS[part];
    const n = (value: number) => value.toFixed(4);
    const material = new THREE.ShaderMaterial({
      name: ink ? `hero-${part}-ink` : `hero-${part}`,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      lights: true,
      fog: true,
      side: ink ? THREE.BackSide : part === 'cloth' ? THREE.DoubleSide : THREE.FrontSide,
      defines: { [`PART_${part.toUpperCase()}`]: '', TURN: n(look.turn), EDGE: n(look.edge), RIM: n(look.rim), RIM_POWER: n(look.rimPower), TINTED: n(look.tinted), ...(ink ? { INK: '' } : {}) },
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        tint: { value: new THREE.Color(look.tint) },
        // Of a line it is the colour itself.
        shadowTint: { value: ink ? new THREE.Color(look.ink) : new THREE.Color(...look.shadow) },
        accent: { value: new THREE.Color(accent) },
        tips: { value: new THREE.Color('#4fa9d6') },
        cloth: { value: textures.cloth },
        kinds: { value: textures.kinds },
      },
    });
    // Shared, not copied: one face, whichever material draws it.
    if (part === 'face') Object.assign(material.uniforms, drawn);
    return material;
  };
  return {
    surface: (part) => make(part, false),
    ink: (part) => make(part, true),
    express({ blink, smile, open, brows, gazeX, gazeY }) {
      drawn.blink.value = blink;
      drawn.smile.value = smile;
      drawn.agape.value = open;
      drawn.brows.value = brows;
      drawn.gaze.value.set(gazeX, gazeY);
    },
  };
}
