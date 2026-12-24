import * as THREE from 'three';
import { clamp01, damp, easeOutCubic, rng, shake } from '../../../lib/scene3d/easing';
import { createBurst, createDrift, createGlows, glowSprite, glowTexture, sparkleTexture } from '../engine/fx';
import type { SceneFactory } from '../Scene3D';

export type BarPulse = 'hitYou' | 'hitHer' | 'miss' | 'swap' | 'shuffle' | 'win' | 'lose';

export interface BarParams {
  /** How drunk each is, 0..100: the room sways with yours. */
  drunk: { you: number; her: number };
  /** Something happened: a new id plays it. */
  pulse: { id: number; kind: BarPulse } | null;
}

/** Dark wood panelling for the back wall. */
function panels(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const random = rng(5);
  for (let i = 0; i < 16; i++) {
    const v = 26 + Math.floor(random() * 12);
    ctx.fillStyle = `rgb(${v + 10},${v},${v - 6})`;
    ctx.fillRect(i * 32, 0, 31, h);
    for (let g = 0; g < 14; g++) {
      ctx.fillStyle = `rgba(0,0,0,${0.08 + random() * 0.1})`;
      ctx.fillRect(i * 32 + random() * 30, 0, 1, h);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  return texture;
}

/** A bottle's outline, turned on a lathe. */
function bottleGeometry(): THREE.LatheGeometry {
  const p = [
    [0, 0], [0.11, 0], [0.12, 0.02], [0.12, 0.42], [0.1, 0.5], [0.045, 0.58], [0.04, 0.74], [0.05, 0.76], [0.0, 0.77],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(p, 14);
}

/** A neon tube along a path, with its glow. */
function neon(points: THREE.Vector3[], color: THREE.ColorRepresentation, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.2);
  const mat = new THREE.MeshBasicMaterial({ color });
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.035, 8, closed), mat);
  return { tube, mat, curve };
}

/**
 * The bar of the Random banner, behind the duel: shelves of bottles lit
 * from behind, neon on the wall, lamps over a glossy counter. The room
 * sways as the player gets drunker and reacts to every round.
 */
export const barScene: SceneFactory<BarParams> = (stage, first) => {
  const { scene, camera } = stage;
  const random = rng(77);
  const glow = glowTexture(stage);
  const soft = glowTexture(stage, 0.4);
  const sparkle = sparkleTexture(stage);
  const PINK = new THREE.Color(0xff3d9a);
  const AMBER = new THREE.Color(0xffa64d);

  scene.background = new THREE.Color(0x0d0309);
  scene.fog = new THREE.Fog(0x12040c, 6, 16);
  scene.add(new THREE.HemisphereLight(0x8a3a68, 0x120508, 1.1));
  // A warm wash down the back wall, so the panelling shows.
  const wash = new THREE.SpotLight(0xff9a6a, 20, 14, 0.9, 0.8, 1.2);
  wash.position.set(0, 6.5, -2.5);
  wash.target.position.set(0, 2, -6);
  scene.add(wash, wash.target);

  // Back wall and shelves.
  const wallTex = stage.track(panels());
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8 }));
  wall.position.set(0, 2.6, -6);
  scene.add(wall);
  const backTex = stage.track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#1a0610');
      g.addColorStop(0.5, '#8a2456');
      g.addColorStop(1, '#2a0818');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })(),
  );
  const backlight = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.8), new THREE.MeshBasicMaterial({ map: backTex, color: 0xb0b0b0 }));
  backlight.position.set(0, 2.5, -5.95);
  scene.add(backlight);
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x2a160e, roughness: 0.5 });
  const shelfYs = [1.35, 2.25, 3.15];
  for (const y of shelfYs) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.07, 0.5), shelfMat);
    shelf.position.set(0, y, -5.7);
    scene.add(shelf);
    // A strip of light under each shelf.
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.03), new THREE.MeshBasicMaterial({ color: 0xffc37a }));
    strip.position.set(0, y - 0.05, -5.44);
    scene.add(strip);
  }
  const bottleColors = [0x3a7d44, 0x8a2b1a, 0xc98a2b, 0x2b4a8a, 0x6a2b6a, 0xd9d2c0, 0x1f5f5a, 0xa83a5a];
  const perShelf = 22;
  const bottles = new THREE.InstancedMesh(
    bottleGeometry(),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.92, emissive: 0x220a14, emissiveIntensity: 1 }),
    perShelf * shelfYs.length,
  );
  const m = new THREE.Object3D();
  const glowPos: number[] = [];
  const glowCol: THREE.Color[] = [];
  shelfYs.forEach((y, s) => {
    for (let i = 0; i < perShelf; i++) {
      const x = -4.3 + (i / (perShelf - 1)) * 8.6 + (random() - 0.5) * 0.1;
      const h = 0.75 + random() * 0.5;
      m.position.set(x, y + 0.035, -5.7 + (random() - 0.5) * 0.15);
      m.scale.set(h * 0.9, h, h * 0.9);
      m.rotation.y = random() * 6;
      m.updateMatrix();
      const index = s * perShelf + i;
      bottles.setMatrixAt(index, m.matrix);
      const c = new THREE.Color(bottleColors[Math.floor(random() * bottleColors.length)]);
      bottles.setColorAt(index, c);
      // Light catches each bottle's shoulder.
      glowPos.push(x, y + 0.4 * h, -5.55);
      glowCol.push(c.clone().lerp(new THREE.Color(0xffffff), 0.4).multiplyScalar(0.16));
    }
  });
  scene.add(bottles);
  const glints = createGlows(stage, { positions: glowPos, colors: glowCol, size: 0.32, texture: soft, flicker: 0.5 });
  scene.add(glints.points);

  // Neon: a cocktail glass and a heart, on the wall either side.
  const glass = neon([
    new THREE.Vector3(-0.55, 0.55, 0), new THREE.Vector3(0.55, 0.55, 0), new THREE.Vector3(0.02, 0.02, 0), new THREE.Vector3(0.02, -0.5, 0), new THREE.Vector3(-0.3, -0.55, 0), new THREE.Vector3(0.32, -0.55, 0),
  ], PINK);
  glass.tube.position.set(-4.9, 4.1, -5.9);
  const heartPts: THREE.Vector3[] = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    heartPts.push(new THREE.Vector3(16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a), 0).multiplyScalar(0.032));
  }
  const heart = neon(heartPts, 0x4fd2ff, true);
  heart.tube.position.set(4.9, 4.15, -5.9);
  scene.add(glass.tube, heart.tube);
  const neonGlowA = glowSprite(glow, PINK, 3.4, 0.5);
  neonGlowA.position.set(-4.9, 4.1, -5.8);
  const neonGlowB = glowSprite(glow, 0x4fd2ff, 3.2, 0.45);
  neonGlowB.position.set(4.9, 4.15, -5.8);
  scene.add(neonGlowA, neonGlowB);
  const neonLightA = new THREE.PointLight(PINK, 6, 7, 2);
  neonLightA.position.set(-4.9, 4, -5.2);
  const neonLightB = new THREE.PointLight(0x4fd2ff, 5, 7, 2);
  neonLightB.position.set(4.9, 4, -5.2);
  scene.add(neonLightA, neonLightB);

  // Pendant lamps over the counter, swaying a little.
  const lamps = [-2.6, 0, 2.6].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 5.2, 0.2);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.6, 4), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    cord.position.y = -0.8;
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.34, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x1c100a, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }));
    shade.position.y = -1.7;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
    bulb.position.y = -1.82;
    const halo = glowSprite(glow, AMBER, 1.3, 0.55);
    halo.position.y = -1.85;
    const light = new THREE.SpotLight(0xffb56b, 22, 9, 0.8, 0.6, 1.5);
    light.position.y = -1.8;
    light.target.position.set(0, -6, 0);
    pivot.add(cord, shade, bulb, halo, light, light.target);
    scene.add(pivot);
    return { pivot, light, halo, phase: random() * 6 };
  });

  // The counter, in front: dark and glossy, with a brass rail.
  const counter = new THREE.Mesh(new THREE.BoxGeometry(14, 1.1, 1.6), new THREE.MeshStandardMaterial({ color: 0x1a0a0a, roughness: 0.18, metalness: 0.35 }));
  counter.position.set(0, 0.55, 0.6);
  scene.add(counter);
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 14, 10), new THREE.MeshStandardMaterial({ color: 0xc8923a, metalness: 0.9, roughness: 0.25 }));
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, 1.14, 1.38);
  scene.add(rail);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), new THREE.MeshStandardMaterial({ color: 0x120608, roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -2;
  scene.add(floor);

  // Bokeh: big soft lights drifting, out of focus, in front of everything.
  const bokeh = createDrift(stage, { count: 36, box: [10, 5, 2], color: 0xff6fb5, size: [0.35, 0.9], wind: [0.06, 0.02, 0], sway: 0.4, texture: soft, opacity: 0.22 });
  bokeh.points.position.set(0, 3, 2.5);
  scene.add(bokeh.points);
  const bokeh2 = createDrift(stage, { count: 24, box: [10, 5, 2], color: 0xffb060, size: [0.3, 0.7], wind: [-0.05, 0.03, 0], sway: 0.4, texture: soft, opacity: 0.18, seed: 9 });
  bokeh2.points.position.set(0, 3, 2);
  scene.add(bokeh2.points);

  // Reactions: a flash on the camera, confetti for a win.
  scene.add(camera);
  const flashMat = new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), flashMat);
  flash.position.z = -0.5;
  flash.renderOrder = 999;
  camera.add(flash);
  const confetti = createBurst(stage, { count: 500, colors: [0xffd166, 0xff4fa3, 0x4fd2ff, 0xffffff], speed: [3, 7], life: [1.6, 2.8], size: [0.06, 0.14], shape: 'up', gravity: 4, drag: 0.7, stagger: 0.4, texture: sparkle, seed: 12, twinkle: true });
  confetti.points.position.set(0, 1.2, 0);
  scene.add(confetti.points);

  let params = first;
  let lastPulse = first.pulse?.id ?? 0;
  let pulse: { kind: BarPulse; at: number } | null = null;
  let now = 0;
  let sway = first.drunk.you;
  let dim = 0;

  const apply = (p: BarParams) => {
    params = p;
    if (p.pulse && p.pulse.id !== lastPulse) {
      lastPulse = p.pulse.id;
      pulse = { kind: p.pulse.kind, at: now };
      if (p.pulse.kind === 'win') confetti.fire(now);
    }
  };

  stage.onFrame((t, dt) => {
    now = t;
    sway += (params.drunk.you - sway) * damp(1.2, dt);
    const drunk = clamp01(sway / 100);
    const k = pulse ? t - pulse.at : 99;
    const kind = pulse?.kind;

    // The flash: pink when you drink the strong one, white for a swap, gold for a win.
    const flashOf = kind === 'hitYou' ? 0.28 : kind === 'swap' ? 0.15 : kind === 'win' ? 0.3 : kind === 'hitHer' ? 0.1 : 0;
    flashMat.color.set(kind === 'win' ? 0xffd166 : kind === 'swap' ? 0xffffff : kind === 'hitHer' ? 0xffb56b : PINK);
    flashMat.opacity = flashOf * Math.max(0, 1 - k / 0.35) ** 2;

    // Lose: the lights go down. Win: they come up.
    const dimGoal = kind === 'lose' && k < 99 ? 0.65 : 0;
    dim += (dimGoal - dim) * damp(0.5, dt);

    // Lamps sway (more when you're drunk) and flare when she drinks the strong one.
    lamps.forEach((lamp, i) => {
      lamp.pivot.rotation.z = Math.sin(t * 0.9 + lamp.phase) * (0.03 + drunk * 0.12);
      lamp.pivot.rotation.x = Math.cos(t * 0.7 + lamp.phase) * (0.02 + drunk * 0.06);
      const flare = kind === 'hitHer' ? Math.max(0, 1 - k / 0.6) * 1.2 : 0;
      const flicker = 1 - (Math.sin(t * 37 + i * 5) > 0.97 ? 0.3 : 0);
      lamp.light.intensity = 22 * (1 + flare) * flicker * (1 - dim);
      lamp.halo.material.opacity = 0.55 * (1 + flare * 0.5) * flicker * (1 - dim * 0.7);
    });
    // Neon hums, and now and then blinks.
    const blinkA = Math.sin(t * 0.8) > 0.985 ? 0.25 : 1;
    glass.mat.color.copy(PINK).multiplyScalar(blinkA * (1 - dim * 0.5));
    neonGlowA.material.opacity = 0.5 * blinkA * (1 - dim * 0.5);
    neonLightA.intensity = 6 * blinkA * (1 - dim);
    neonGlowB.material.opacity = 0.45 * (1 - dim * 0.5);
    neonLightB.intensity = 5 * (1 - dim);
    wash.intensity = 20 * (1 - dim);

    // The camera: on a stool, looking up a little; it swims as you get drunk, and is knocked by a strong glass.
    const swimX = Math.sin(t * 0.7) * 0.25 * drunk + Math.sin(t * 0.23) * 0.08;
    const swimY = Math.sin(t * 0.9 + 1) * 0.12 * drunk;
    const knock = kind === 'hitYou' ? shake(k, 0.6, 0.12) : kind === 'lose' ? shake(k, 0.8, 0.06) : { x: 0, y: 0 };
    const punch = kind === 'hitYou' ? Math.sin(clamp01(k / 0.5) * Math.PI) * 0.8 : kind === 'win' ? easeOutCubic(clamp01(k / 1.2)) * 0.6 : 0;
    camera.position.set(swimX + knock.x, 2.2 + swimY + knock.y, 4.8 - punch);
    camera.lookAt(swimX * 0.4, 2.0, -4);
    camera.rotation.z += Math.sin(t * 0.6) * 0.05 * drunk + (kind === 'lose' ? Math.min(0.12, k * 0.05) : 0);
    camera.fov = 46 + drunk * 5 + Math.sin(t * 1.1) * 2 * drunk;
    camera.updateProjectionMatrix();

    stage.setBloom(0.55 + drunk * 0.35, 0.5, 0.78);
    glints.update(t);
    bokeh.update(t);
    bokeh2.update(t);
    confetti.update(t);
  });

  apply(first);
  return { update: apply };
};
