import * as THREE from 'three';
import { rng } from '../../../lib/scene3d/easing';
import type { Stage } from './stage';

/**
 * Effects shared by the scenes. Particles move on the GPU (their path is a
 * formula of time in the vertex shader), so a burst of thousands costs the
 * CPU nothing per frame. Textures are drawn on small canvases: nothing to
 * download, a few hundred KB at most.
 */

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void, height = size): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
  draw(canvas.getContext('2d')!, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A soft round glow, white, to tint. */
export function glowTexture(stage: Stage, hardness = 0): THREE.Texture {
  return stage.track(
    canvasTexture(128, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.15 + hardness * 0.5, 'rgba(255,255,255,0.75)');
      g.addColorStop(0.45 + hardness * 0.3, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }),
  );
}

/** A five-pointed star with a soft halo. */
export function starTexture(stage: Stage): THREE.Texture {
  return stage.track(
    canvasTexture(256, (ctx, s) => {
      const c = s / 2;
      const halo = ctx.createRadialGradient(c, c, 0, c, c, c);
      halo.addColorStop(0, 'rgba(255,255,255,0.55)');
      halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, s, s);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? s * 0.36 : s * 0.15;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#fff';
      ctx.shadowBlur = 18;
      ctx.fill();
    }),
  );
}

/** A four-pointed sparkle, for glints. */
export function sparkleTexture(stage: Stage): THREE.Texture {
  return stage.track(
    canvasTexture(128, (ctx, s) => {
      const c = s / 2;
      const g = ctx.createRadialGradient(c, c, 0, c, c, c * 0.5);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const [w, h] of [[s * 0.04, s * 0.5], [s * 0.5, s * 0.04]]) {
        ctx.beginPath();
        ctx.ellipse(c, c, w, h, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }),
  );
}

/** Text on a transparent canvas; `aspect` is width / height. */
export function textTexture(stage: Stage, text: string, options: { font?: string; color?: string; glow?: string; height?: number } = {}): { texture: THREE.Texture; aspect: number } {
  const { font = '700 96px Poppins, system-ui, sans-serif', color = '#fff', glow, height = 128 } = options;
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = font;
  const width = Math.ceil(measure.measureText(text).width + height * 0.5);
  const texture = stage.track(
    canvasTexture(
      width,
      (ctx) => {
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (glow) {
          ctx.shadowColor = glow;
          ctx.shadowBlur = height * 0.18;
        }
        ctx.fillStyle = color;
        ctx.fillText(text, width / 2, height / 2 + height * 0.04);
      },
      height,
    ),
  );
  return { texture, aspect: width / height };
}

/** An additive sprite: a glow, a flare. */
export function glowSprite(texture: THREE.Texture, color: THREE.ColorRepresentation, size: number, opacity = 1): THREE.Sprite {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  sprite.scale.setScalar(size);
  return sprite;
}

export interface Burst {
  points: THREE.Points;
  /** Fires it at scene time `t` (seconds). */
  fire(t: number): void;
  update(t: number): void;
}

export interface BurstOptions {
  count: number;
  colors: THREE.ColorRepresentation[];
  /** Start speed range, units/s. */
  speed: [number, number];
  /** Life range, s. */
  life: [number, number];
  size: [number, number];
  gravity?: number;
  /** 0: none, higher slows them sooner. */
  drag?: number;
  /** `sphere` in every direction, `up` a fountain, `ring` flat out round Y, `in` from a shell to the centre. */
  shape?: 'sphere' | 'up' | 'ring' | 'in';
  /** Radius of the shell for `in`. */
  radius?: number;
  /** Spread of start times, s: a stream instead of a pop. */
  stagger?: number;
  texture: THREE.Texture;
  seed?: number;
  /** Twinkle: the size flickers. */
  twinkle?: boolean;
}

const BURST_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uStart;
  uniform float uGravity;
  uniform float uDrag;
  uniform float uScale;
  uniform float uTwinkle;
  attribute vec3 aVelocity;
  attribute vec3 aColor;
  attribute vec4 aLife; // life, size, delay, seed
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float age = uTime - uStart - aLife.z;
    float k = clamp(age / aLife.x, 0.0, 1.0);
    // Drag: the distance of an exponentially slowing particle.
    float travel = uDrag > 0.0 ? (1.0 - exp(-uDrag * age)) / uDrag : age;
    vec3 p = position + aVelocity * travel + vec3(0.0, -0.5 * uGravity * age * age, 0.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float alive = step(0.0, age) * step(age, aLife.x);
    float tw = mix(1.0, 0.55 + 0.45 * sin(uTime * 22.0 + aLife.w * 40.0), uTwinkle);
    gl_PointSize = aLife.y * uScale * tw * (1.0 - k * 0.6) / -mv.z * alive;
    vColor = aColor;
    vAlpha = alive * smoothstep(0.0, 0.08, k) * (1.0 - smoothstep(0.55, 1.0, k));
  }
`;

const BURST_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha);
    if (gl_FragColor.a < 0.003) discard;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

/** A burst of particles: sparks, confetti, petals... */
export function createBurst(stage: Stage, o: BurstOptions): Burst {
  const count = Math.max(1, Math.round(o.count * stage.quality.particles));
  const random = rng(o.seed ?? 1);
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const life = new Float32Array(count * 4);
  const palette = o.colors.map((c) => new THREE.Color(c));
  const between = ([a, b]: [number, number]) => a + (b - a) * random();
  const dir = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const shape = o.shape ?? 'sphere';
    if (shape === 'up') dir.set((random() - 0.5) * 0.7, 1, (random() - 0.5) * 0.7).normalize();
    else if (shape === 'ring') {
      const a = random() * Math.PI * 2;
      dir.set(Math.cos(a), (random() - 0.5) * 0.15, Math.sin(a));
    } else dir.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize();
    const speed = between(o.speed);
    const lifeS = between(o.life);
    if (shape === 'in') {
      // From the shell to the centre, arriving as they die.
      const r = o.radius ?? 3;
      pos.set([dir.x * r, dir.y * r, dir.z * r], i * 3);
      const v = r / lifeS;
      vel.set([-dir.x * v, -dir.y * v, -dir.z * v], i * 3);
    } else vel.set([dir.x * speed, dir.y * speed, dir.z * speed], i * 3);
    const c = palette[Math.floor(random() * palette.length)];
    col.set([c.r, c.g, c.b], i * 3);
    life.set([lifeS, between(o.size), random() * (o.stagger ?? 0), random()], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aVelocity', new THREE.BufferAttribute(vel, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geometry.setAttribute('aLife', new THREE.BufferAttribute(life, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStart: { value: 1e9 },
      uGravity: { value: o.gravity ?? 0 },
      uDrag: { value: o.drag ?? 0 },
      uScale: { value: stage.size.height * 0.9 },
      uTwinkle: { value: o.twinkle ? 1 : 0 },
      uMap: { value: o.texture },
    },
    vertexShader: BURST_VERTEX,
    fragmentShader: BURST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return {
    points,
    fire: (t) => void (material.uniforms.uStart.value = t),
    update: (t) => {
      material.uniforms.uTime.value = t;
      material.uniforms.uScale.value = stage.size.height * Math.min(2, stage.renderer.getPixelRatio()) * 0.9;
    },
  };
}

const DRIFT_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform vec3 uBox;
  uniform vec3 uWind;
  attribute vec4 aSeed; // phase, speed, size, sway
  varying float vAlpha;
  void main() {
    vec3 p = position + uWind * uTime * aSeed.y;
    p.x += sin(uTime * 0.7 * aSeed.y + aSeed.x * 6.28) * aSeed.w;
    p.z += cos(uTime * 0.5 * aSeed.y + aSeed.x * 3.1) * aSeed.w;
    // Wraps round inside the box, so the field never runs out.
    p = mod(p + uBox * 0.5, uBox) - uBox * 0.5;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSeed.z * uScale / -mv.z;
    vAlpha = 0.55 + 0.45 * sin(uTime * 1.7 + aSeed.x * 20.0);
  }
`;

const DRIFT_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(uColor * tex.rgb, tex.a * vAlpha * uOpacity);
    if (gl_FragColor.a < 0.003) discard;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Motes that drift forever inside a box round the origin: dust, fireflies, bokeh, snow. */
export function createDrift(stage: Stage, o: { count: number; box: [number, number, number]; color: THREE.ColorRepresentation; size: [number, number]; wind?: [number, number, number]; sway?: number; texture: THREE.Texture; opacity?: number; seed?: number; blending?: THREE.Blending }) {
  const count = Math.max(1, Math.round(o.count * stage.quality.particles));
  const random = rng(o.seed ?? 3);
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos.set([(random() - 0.5) * o.box[0], (random() - 0.5) * o.box[1], (random() - 0.5) * o.box[2]], i * 3);
    seed.set([random(), 0.5 + random(), o.size[0] + (o.size[1] - o.size[0]) * random(), (o.sway ?? 0.2) * random()], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 600 },
      uBox: { value: new THREE.Vector3(...o.box) },
      uWind: { value: new THREE.Vector3(...(o.wind ?? [0, 0.05, 0])) },
      uMap: { value: o.texture },
      uColor: { value: new THREE.Color(o.color) },
      uOpacity: { value: o.opacity ?? 1 },
    },
    vertexShader: DRIFT_VERTEX,
    fragmentShader: DRIFT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: o.blending ?? THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return {
    points,
    material,
    update: (t: number) => {
      material.uniforms.uTime.value = t;
      material.uniforms.uScale.value = stage.size.height * Math.min(2, stage.renderer.getPixelRatio()) * 0.9;
    },
  };
}

/** A column of light, brightest at the base, with bands running up it. */
export function createPillar(color: THREE.ColorRepresentation, radius: number, height: number) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(1.0 - abs(dot(vNormal, vView)), 1.5);
        float core = 1.0 - rim;
        float fade = pow(1.0 - vUv.y, 1.6);
        float bands = 0.75 + 0.25 * sin(vUv.y * 40.0 - uTime * 9.0);
        float a = (core * 0.9 + 0.2) * fade * bands * uOpacity;
        gl_FragColor = vec4(uColor * (0.55 + core * 0.75), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const geometry = new THREE.CylinderGeometry(radius, radius * 1.15, height, 32, 1, true);
  geometry.translate(0, height / 2, 0);
  const mesh = new THREE.Mesh(geometry, material);
  return { mesh, material };
}

/** A flat ring that grows and fades: a shockwave. */
export function createShockwave(color: THREE.ColorRepresentation) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float ring = smoothstep(0.72, 0.93, d) * (1.0 - smoothstep(0.93, 1.0, d));
        gl_FragColor = vec4(uColor * 1.6, ring * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  return { mesh, material };
}

/** Rays of light turning slowly behind something: a plane facing the camera. */
export function createRays(color: THREE.ColorRepresentation, count = 14) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 }, uCount: { value: count }, uUpper: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uCount;
      /** 1: only the upper half of the fan, for rays rising from a horizon. */
      uniform float uUpper;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        float a = atan(p.y, p.x);
        float rays = pow(0.5 + 0.5 * sin(a * uCount + uTime * 0.35), 6.0);
        float rays2 = pow(0.5 + 0.5 * sin(a * uCount * 0.5 - uTime * 0.22 + 1.7), 10.0);
        float fall = (1.0 - smoothstep(0.0, 1.0, r)) * smoothstep(0.0, 0.12, r);
        float upper = mix(1.0, smoothstep(0.47, 0.56, vUv.y), uUpper);
        gl_FragColor = vec4(uColor, (rays * 0.7 + rays2 * 0.5) * fall * upper * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  return { mesh, material };
}

/** A sky: a big sphere seen from inside, a gradient from `top` to `bottom`, with a glow at `horizon`. */
export function createSky(top: THREE.ColorRepresentation, bottom: THREE.ColorRepresentation, glow: THREE.ColorRepresentation = bottom, radius = 90) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTop: { value: new THREE.Color(top) }, uBottom: { value: new THREE.Color(bottom) }, uGlow: { value: new THREE.Color(glow) }, uGlowAmount: { value: 0.5 } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uBottom;
      uniform vec3 uGlow;
      uniform float uGlowAmount;
      varying vec3 vDir;
      void main() {
        float h = vDir.y * 0.5 + 0.5;
        vec3 c = mix(uBottom, uTop, smoothstep(0.3, 0.85, h));
        c += uGlow * uGlowAmount * exp(-abs(vDir.y) * 7.0);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), material);
  mesh.renderOrder = -10;
  return { mesh, material };
}

/**
 * A picture standing in the scene, upright on its bottom edge: a companion's
 * sprite. Lit like the scene round it by tinting, with a rim of `rim`.
 */
export function createCutout(texture: THREE.Texture, height: number) {
  const image = texture.image as { width: number; height: number } | undefined;
  const aspect = image ? image.width / image.height : 0.5;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uRim: { value: new THREE.Color(0, 0, 0) },
      uOpacity: { value: 1 },
      uFlip: { value: 0 },
      /** Fades the picture's bottom edge out over this much of its height: sprites end at the knees. */
      uFadeBottom: { value: 0.3 },
    },
    vertexShader: /* glsl */ `
      uniform float uFlip;
      varying vec2 vUv;
      void main() {
        vUv = vec2(mix(uv.x, 1.0 - uv.x, uFlip), uv.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      uniform vec3 uRim;
      uniform float uOpacity;
      uniform float uFadeBottom;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uMap, vUv);
        c.a *= smoothstep(0.0, uFadeBottom, vUv.y);
        // A rim light: brighter where the picture's edge is near, from the alpha round it.
        float e = 0.006;
        float around = texture2D(uMap, vUv + vec2(e, 0.0)).a + texture2D(uMap, vUv - vec2(e, 0.0)).a
                     + texture2D(uMap, vUv + vec2(0.0, e)).a + texture2D(uMap, vUv - vec2(0.0, e)).a;
        float edge = clamp(1.0 - around * 0.25, 0.0, 1.0) * c.a;
        vec3 rgb = c.rgb * uTint + uRim * edge * 2.0;
        gl_FragColor = vec4(rgb, c.a * uOpacity);
        if (gl_FragColor.a < 0.02) discard;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: true,
  });
  const geometry = new THREE.PlaneGeometry(height * aspect, height);
  geometry.translate(0, height / 2, 0);
  const mesh = new THREE.Mesh(geometry, material);
  return { mesh, material, width: height * aspect };
}

/** Glows at fixed places, one draw call for all of them: the lanterns' halos, windows. */
export function createGlows(stage: Stage, o: { positions: number[]; colors: THREE.Color[]; size: number; texture: THREE.Texture; flicker?: number }) {
  const count = o.colors.length;
  const col = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const random = rng(17);
  o.colors.forEach((c, i) => {
    col.set([c.r, c.g, c.b], i * 3);
    seed[i] = random();
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(o.positions), 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 600 }, uSize: { value: o.size }, uFlicker: { value: o.flicker ?? 0 }, uMap: { value: o.texture }, uTint: { value: new THREE.Color(1, 1, 1) }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;
      uniform float uSize;
      uniform float uFlicker;
      attribute vec3 aColor;
      attribute float aSeed;
      varying vec3 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float f = 1.0 - uFlicker * (0.5 + 0.5 * sin(uTime * (5.0 + aSeed * 7.0) + aSeed * 50.0)) * 0.5;
        gl_PointSize = uSize * uScale * f / -mv.z;
        vColor = aColor * f;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      uniform float uOpacity;
      varying vec3 vColor;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(vColor * uTint * tex.rgb, tex.a * uOpacity);
        if (gl_FragColor.a < 0.003) discard;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return {
    points,
    material,
    update: (t: number) => {
      material.uniforms.uTime.value = t;
      material.uniforms.uScale.value = stage.size.height * Math.min(2, stage.renderer.getPixelRatio()) * 0.9;
    },
  };
}
