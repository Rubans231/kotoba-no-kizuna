import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FrameBudget, PROFILES, pixelRatio } from '../../../lib/scene3d/quality';
import type { QualityProfile } from '../../../lib/scene3d/quality';
import { makeFinish } from './finish';
import type { Finish } from './finish';

export type FrameCallback = (t: number, dt: number) => void;

/**
 * One WebGL canvas with its scene, camera and loop. Everything a scene makes
 * goes in `scene` or through `track`, and `dispose` frees all of it on the
 * GPU and drops the context: nothing of a summon stays in video memory after
 * it closes.
 */
export interface Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  quality: QualityProfile;
  /** Runs every drawn frame: seconds since the stage started, and since the last frame. */
  onFrame(cb: FrameCallback): void;
  /** Busy: draw every frame. Idle: at most `idleFps`, to leave the GPU to the model. */
  setBusy(busy: boolean): void;
  /** Bloom, when this tier has it. */
  setBloom(strength: number, radius?: number, threshold?: number): void;
  /** How a picture with figures in it is finished, when this tier has post-processing; until it is set, it isn't. */
  setFinish(look: Finish): void;
  /** Something to dispose with the stage that isn't in the scene (a shared texture, say). */
  track<T extends { dispose(): void }>(thing: T): T;
  loadTexture(url: string): Promise<THREE.Texture>;
  /** Size of the canvas in CSS px. */
  readonly size: { width: number; height: number };
  dispose(): void;
}

export interface StageOptions {
  /** Frames per second while idle; 0 keeps drawing every frame. */
  idleFps?: number;
  /** Background; null for a transparent canvas over the page. */
  clearColor?: THREE.ColorRepresentation | null;
  fov?: number;
}

function disposeMaterial(material: THREE.Material) {
  for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
  const uniforms = (material as THREE.ShaderMaterial).uniforms;
  if (uniforms) for (const u of Object.values(uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
  material.dispose();
}

/** Frees what an object and its children hold on the GPU. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach(disposeMaterial);
    else if (m) disposeMaterial(m);
  });
}

export function createStage(host: HTMLElement, quality: QualityProfile, options: StageOptions = {}): Stage {
  const { idleFps = 0, clearColor = 0x000000, fov = 40 } = options;
  const renderer = new THREE.WebGLRenderer({
    antialias: quality.antialias && !quality.bloom,
    alpha: clearColor === null,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  if (clearColor === null) renderer.setClearColor(0x000000, 0);
  else renderer.setClearColor(clearColor, 1);
  if (quality.shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 200);
  const tracked: { dispose(): void }[] = [];
  const callbacks: FrameCallback[] = [];
  const size = { width: 1, height: 1 };

  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  let finish: ReturnType<typeof makeFinish> | null = null;
  const makeComposer = () => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality.msaa });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    finish = makeFinish(camera);
    composer.addPass(finish.figures);
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.8, 0.5, 0.85);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.addPass(finish.grade);
  };
  if (quality.bloom) makeComposer();

  const resize = () => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    size.width = width;
    size.height = height;
    const dpr = pixelRatio(quality, width, height, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (composer) {
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      // The bloom works at half size: it is a blur, so nobody sees the difference.
      bloom?.setSize((width * dpr) / 2, (height * dpr) / 2);
      finish?.resize(width * dpr, height * dpr);
    }
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  // Not drawn while the window is hidden or the canvas is scrolled away.
  let visible = true;
  const seen = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
  });
  seen.observe(host);

  let busy = true;
  let raf = 0;
  let disposed = false;
  const born = performance.now();
  const elapsed = () => (performance.now() - born) / 1000;
  let last = 0;
  let lastDrawn = 0;
  const budget = new FrameBudget();

  const stage: Stage = {
    renderer,
    scene,
    camera,
    quality,
    size,
    onFrame: (cb) => void callbacks.push(cb),
    setBusy: (b) => void (busy = b),
    setBloom: (strength, radius, threshold) => {
      if (!bloom) return;
      bloom.strength = strength;
      if (radius !== undefined) bloom.radius = radius;
      if (threshold !== undefined) bloom.threshold = threshold;
    },
    setFinish: (look) => finish?.set(look),
    track: (thing) => {
      tracked.push(thing);
      return thing;
    },
    loadTexture: (url) =>
      new Promise((resolve, reject) => {
        new THREE.TextureLoader().load(
          url,
          (texture) => {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
            if (disposed) texture.dispose();
            else tracked.push(texture);
            resolve(texture);
          },
          undefined,
          reject,
        );
      }),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      seen.disconnect();
      disposeTree(scene);
      for (const thing of tracked) thing.dispose();
      composer?.renderTarget1.dispose();
      composer?.renderTarget2.dispose();
      bloom?.dispose();
      finish?.dispose();
      composer?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };

  /** Too slow for this tier: the low one, for the rest of the scene. */
  const stepDown = () => {
    stage.quality = PROFILES.low;
    quality = PROFILES.low;
    composer?.renderTarget1.dispose();
    composer?.renderTarget2.dispose();
    bloom?.dispose();
    finish?.dispose();
    composer?.dispose();
    composer = null;
    bloom = null;
    finish = null;
    // The lights too: materials are only compiled again without shadows when
    // no light casts one. Otherwise the last shadow map stays on the scene, frozen.
    scene.traverse((object) => {
      if ((object as THREE.Light).isLight) object.castShadow = false;
    });
    renderer.shadowMap.enabled = false;
    resize();
  };

  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (!visible || document.hidden) return;
    // Development: the animation lab can hold the scenes at a given second, for screenshots.
    const held = import.meta.env.DEV ? (window as { __scene3dTime?: number }).__scene3dTime : undefined;
    const now = held ?? elapsed();
    if (!busy && idleFps > 0 && now - lastDrawn < 1 / idleFps) return;
    const dt = Math.max(0, Math.min(0.1, now - last));
    last = now;
    lastDrawn = now;
    for (const cb of callbacks) cb(now, dt);
    if (composer) {
      finish?.update();
      composer.render(dt);
    } else renderer.render(scene, camera);
    // The time between frames is what the player sees. Only frames drawn at
    // full rate count: idle ones are slow on purpose.
    if (busy && quality.tier === 'high' && budget.add(dt * 1000)) stepDown();
  };
  raf = requestAnimationFrame(loop);
  // Development: what the stages hold on the GPU, to check that closing one frees it all.
  if (import.meta.env.DEV) {
    const w = window as { __scene3dStages?: Set<THREE.WebGLRenderer> };
    (w.__scene3dStages ??= new Set()).add(renderer);
    tracked.push({ dispose: () => w.__scene3dStages?.delete(renderer) });
  }
  return stage;
}
