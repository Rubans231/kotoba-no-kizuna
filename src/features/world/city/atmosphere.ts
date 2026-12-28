import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import type { Shared } from './pieces';

/**
 * The sky and light of the city, by day, at sunset and at night, fading from
 * one to the next: a painted sky with anime clouds, stars and a moon, the
 * sun's shadows round the player, haze, bloom, and the sky itself as what
 * glass, cars and wet roads reflect.
 */

export type Hour = 'day' | 'sunset' | 'night';
export const HOURS: Hour[] = ['day', 'sunset', 'night'];

interface Look {
  zenith: THREE.Color;
  horizon: THREE.Color;
  cloud: THREE.Color;
  cloudShade: THREE.Color;
  sun: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  fog: THREE.Color;
  toSun: THREE.Vector3;
  sunPower: number;
  hemiPower: number;
  environment: number;
  exposure: number;
  night: number;
  bloom: number;
  threshold: number;
  /** The finish (scene3d/engine/finish.ts): the figures' rim, and the picture's own colours. */
  shadows: THREE.Color;
  lights: THREE.Color;
  rim: number;
  contrast: number;
  colour: number;
  glow: number;
  vignette: number;
}

const toSun = (elevation: number, azimuth: number) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(azimuth));
const c = (hex: string) => new THREE.Color(hex);
/** Added to a colour on the screen, and not a colour itself. */
const tone = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b);

const LOOKS: Record<Hour, Look> = {
  day: {
    zenith: c('#2f7cc4'), horizon: c('#bcdcee'), cloud: c('#ffffff'), cloudShade: c('#9fb9d2'), sun: c('#fff1d8'), hemiSky: c('#a9cbea'), hemiGround: c('#8c8478'), fog: c('#b5cfe0'),
    toSun: toSun(48, 35), sunPower: 2.9, hemiPower: 1.0, environment: 0.6, exposure: 1, night: 0, bloom: 0.22, threshold: 1.1,
    shadows: tone(-0.004, 0.0, 0.018), lights: tone(0.004, -0.002, -0.010), rim: 0.36, contrast: 0.12, colour: 0.18, glow: 0.14, vignette: 0.12,
  },
  sunset: {
    zenith: c('#3c4f8f'), horizon: c('#f6a96e'), cloud: c('#ffc39a'), cloudShade: c('#8a6c9c'), sun: c('#ffb066'), hemiSky: c('#9b9fd0'), hemiGround: c('#80604f'), fog: c('#c99a8e'),
    toSun: toSun(17, 55), sunPower: 3.2, hemiPower: 0.95, environment: 0.65, exposure: 1, night: 0.42, bloom: 0.32, threshold: 1.05,
    shadows: tone(0.008, -0.004, 0.026), lights: tone(0.014, 0.0, -0.016), rim: 0.5, contrast: 0.1, colour: 0.1, glow: 0.2, vignette: 0.18,
  },
  night: {
    zenith: c('#050a22'), horizon: c('#27335f'), cloud: c('#2c3763'), cloudShade: c('#141b3c'), sun: c('#8fb4ff'), hemiSky: c('#4c63a8'), hemiGround: c('#2c2330'), fog: c('#19213f'),
    toSun: toSun(32, 150), sunPower: 0.7, hemiPower: 0.8, environment: 0.75, exposure: 1.12, night: 1, bloom: 0.3, threshold: 1.02,
    shadows: tone(-0.004, 0.002, 0.022), lights: tone(0.0, -0.004, 0.004), rim: 0.8, contrast: 0.1, colour: 0.1, glow: 0.16, vignette: 0.2,
  },
};

const COLOURS = ['zenith', 'horizon', 'cloud', 'cloudShade', 'sun', 'hemiSky', 'hemiGround', 'fog', 'shadows', 'lights'] as const;
const NUMBERS = ['sunPower', 'hemiPower', 'environment', 'exposure', 'night', 'bloom', 'threshold', 'rim', 'contrast', 'colour', 'glow', 'vignette'] as const;
const FADE_S = 2.5;
/** Shadows are drawn this far round the player, m. */
const SHADOWED = 75;

const SKY_VERTEX = /* glsl */ `
varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 zenith, horizon, cloud, cloudShade, sun, toSun;
uniform float night, time;
varying vec3 vWay;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float blotch(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
}
float heaps(vec2 p) {
  float sum = 0.0, size = 0.5;
  for (int k = 0; k < 5; k++) { sum += blotch(p) * size; p = p * 2.03 + 7.1; size *= 0.5; }
  return sum;
}
void main() {
  vec3 way = normalize(vWay);
  float up = max(way.y, 0.0);
  vec3 colour = mix(horizon, zenith, pow(up, 0.5));
  float facing = max(dot(way, toSun), 0.0);
  float dark = smoothstep(0.6, 1.0, night);
  colour += sun * pow(facing, 7.0) * mix(0.22, 0.06, dark);
  vec2 cell = floor(way.xz / (way.y + 0.35) * 260.0);
  colour += vec3(step(0.9975, hash(cell)) * dark * smoothstep(0.05, 0.3, way.y)) * 1.3;
  colour += sun * smoothstep(mix(0.9993, 0.9996, dark), mix(0.9996, 0.9998, dark), facing) * 2.5;
  vec2 at = way.xz / (up + 0.16) * 1.25 + vec2(time * 0.006, 0.0);
  float thick = heaps(at);
  float here = smoothstep(0.56, 0.6, thick) * smoothstep(0.02, 0.16, way.y);
  float sunward = heaps(at + toSun.xz * 0.07);
  colour = mix(colour, mix(cloud, cloudShade, smoothstep(-0.03, 0.05, sunward - thick) * 0.8), here * 0.92);
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Atmosphere {
  set(hour: Hour): void;
  update(dt: number, player: THREE.Vector3): void;
  dispose(): void;
}

export function makeAtmosphere(stage: Stage, shared: Shared, hour: Hour, onNight: (night: number) => void): Atmosphere {
  const { scene, renderer, camera } = stage;
  const copy = (from: Look): Look => ({ ...from, ...Object.fromEntries(COLOURS.map((key) => [key, from[key].clone()])), toSun: from.toSun.clone() });
  const now = copy(LOOKS[hour]);
  let from = copy(now);
  let to = LOOKS[hour];
  let done = 1;

  const uniforms = {
    zenith: { value: now.zenith }, horizon: { value: now.horizon }, cloud: { value: now.cloud }, cloudShade: { value: now.cloudShade },
    sun: { value: now.sun }, toSun: { value: now.toSun }, night: shared.night, time: shared.time,
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1900, 40, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT }));
  sky.frustumCulled = false;
  scene.add(sky);

  const fog = new THREE.Fog(now.fog, 120, 900);
  scene.fog = fog;
  const hemisphere = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  if (stage.quality.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(stage.quality.shadows * 4);
    const box = sun.shadow.camera;
    box.left = box.bottom = -SHADOWED;
    box.right = box.top = SHADOWED;
    box.near = 1;
    box.far = 700;
    box.updateProjectionMatrix();
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.05;
  }
  scene.add(hemisphere, sun, sun.target);
  // Vivid, as anime is; ACES would grey the neon.
  renderer.toneMapping = THREE.NeutralToneMapping;

  // What is reflected: the same sky over a dark street, small.
  const mirror = new THREE.Scene();
  mirror.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), sky.material));
  const street = new THREE.MeshBasicMaterial({ color: now.hemiGround, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(48, 24).rotateX(-Math.PI / 2), street);
  floor.position.y = -3;
  mirror.add(floor);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let reflected: THREE.WebGLRenderTarget | null = null;
  const reflect = () => {
    street.color.copy(now.hemiGround).multiplyScalar(0.6);
    const fresh = pmrem.fromScene(mirror, 0, 0.1, 120);
    scene.environment = fresh.texture;
    reflected?.dispose();
    reflected = fresh;
  };

  const apply = () => {
    fog.color.copy(now.fog);
    hemisphere.color.copy(now.hemiSky);
    hemisphere.groundColor.copy(now.hemiGround);
    hemisphere.intensity = now.hemiPower;
    sun.color.copy(now.sun);
    sun.intensity = now.sunPower;
    scene.environmentIntensity = now.environment;
    renderer.toneMappingExposure = now.exposure;
    shared.night.value = now.night;
    stage.setBloom(now.bloom, 0.55, now.threshold);
    stage.setFinish({ ...now, sky: now.hemiSky });
    onNight(now.night);
  };
  apply();
  reflect();

  const right = new THREE.Vector3();
  const above = new THREE.Vector3();
  const centre = new THREE.Vector3();
  return {
    set(next) {
      if (LOOKS[next] === to) return;
      from = copy(now);
      to = LOOKS[next];
      done = 0;
    },
    update(dt, player) {
      if (done < 1) {
        done = Math.min(1, done + dt / FADE_S);
        const t = done * done * (3 - 2 * done);
        for (const key of COLOURS) now[key].lerpColors(from[key], to[key], t);
        for (const key of NUMBERS) now[key] = from[key] + (to[key] - from[key]) * t;
        now.toSun.lerpVectors(from.toSun, to.toSun, t).normalize();
        apply();
        if (done === 1) reflect();
      }
      sky.position.copy(camera.position);
      // Moved a whole texel at a time, or the shadows' edges crawl as you walk.
      right.set(now.toSun.z, 0, -now.toSun.x).normalize();
      above.crossVectors(now.toSun, right);
      const texel = (SHADOWED * 2) / sun.shadow.mapSize.x;
      centre.copy(player);
      const across = centre.dot(right);
      const high = centre.dot(above);
      centre.addScaledVector(right, Math.round(across / texel) * texel - across).addScaledVector(above, Math.round(high / texel) * texel - high);
      sun.target.position.copy(centre);
      sun.position.copy(centre).addScaledVector(now.toSun, 340);
    },
    dispose() {
      reflected?.dispose();
      pmrem.dispose();
      floor.geometry.dispose();
      street.dispose();
      (mirror.children[0] as THREE.Mesh).geometry.dispose();
    },
  };
}
