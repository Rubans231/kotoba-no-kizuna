import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clamp01, easeOutCubic, easeOutExpo, lerp, phase, shake } from '../../../lib/scene3d/easing';
import { RARITY_HEX } from '../../../lib/scene3d/timelines';
import { REEL } from '../../../lib/summon/reel';
import { createBurst, createDrift, createPillar, createRays, createShockwave, createSky, glowSprite, glowTexture, sparkleTexture } from '../engine/fx';
import type { Stage } from '../engine/stage';
import type { SceneFactory } from '../Scene3D';

export interface RevealParams {
  /** null: not a companion (gems, an item), a short sparkle. */
  rarity: 3 | 4 | 5 | null;
  /** The reel's tick showing now (-1 before the first); each new one pulses the stage. */
  tick: number;
  /** The reel has stopped on her: the burst. */
  locked: boolean;
}

/** A magic circle for the floor: rings, ticks and a star, drawn once. */
function circleTexture(stage: Stage): THREE.Texture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = 6;
  const ring = (r: number, w: number) => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  };
  ring(c * 0.96, 4);
  ring(c * 0.9, 1.5);
  ring(c * 0.62, 3);
  ring(c * 0.56, 1.5);
  ring(c * 0.2, 2);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const long = i % 6 === 0;
    ctx.lineWidth = long ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * c * 0.9, c + Math.sin(a) * c * 0.9);
    ctx.lineTo(c + Math.cos(a) * c * (long ? 0.74 : 0.84), c + Math.sin(a) * c * (long ? 0.74 : 0.84));
    ctx.stroke();
  }
  ctx.lineWidth = 2.5;
  for (const offset of [0, Math.PI]) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = offset - Math.PI / 2 + (i * Math.PI * 2) / 3;
      ctx.lineTo(c + Math.cos(a) * c * 0.56, c + Math.sin(a) * c * 0.56);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * c * 0.76, c + Math.sin(a) * c * 0.76, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = stage.track(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** How fast the reel goes at a tick, 0..1: 1 while it races, less as it slows. */
function reelSpeed(tick: number): number {
  if (tick < 1) return 0.4;
  const k = Math.min(tick, REEL.ticks.length - 1);
  return clamp01(0.072 / (REEL.ticks[k] - REEL.ticks[k - 1]));
}

/**
 * The stage behind the summon reel: a magic circle that flashes with every
 * silhouette going by, rays that turn with the reel, a colour that creeps
 * from a three-star's blue to the rarity's own as it slows, and the burst
 * when it stops: a pillar of light, a shockwave, sparks, and for a five-star
 * a shake and gold falling. The silhouettes and the splash art are on top (DOM).
 */
export const revealScene: SceneFactory<RevealParams> = (stage, first) => {
  const { scene, camera } = stage;
  const high = stage.quality.tier === 'high';
  const rarity = first.rarity;
  const final = new THREE.Color(rarity ? RARITY_HEX[rarity] : 0x7fe0c8);
  const start = new THREE.Color(rarity && rarity > 3 ? RARITY_HEX[3] : final);
  const color = start.clone();

  const glow = glowTexture(stage);
  const soft = glowTexture(stage, 0.4);
  const sparkle = sparkleTexture(stage);

  const sky = createSky(0x0b0b26, 0x020208, start, 60);
  scene.add(sky.mesh);
  scene.fog = new THREE.FogExp2(0x050512, 0.035);
  const dust = createDrift(stage, { count: 260, box: [24, 14, 24], color: 0xaab4ff, size: [0.05, 0.14], wind: [0, 0.08, 0], sway: 0.3, texture: soft, opacity: 0.55 });
  scene.add(dust.points);

  if (high) {
    const pmrem = new THREE.PMREMGenerator(stage.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    stage.track(env);
    scene.environment = env;
    scene.environmentIntensity = 0.15;
  }
  scene.add(new THREE.AmbientLight(0x404060, 0.6));
  const key = new THREE.PointLight(color, 10, 18, 2);
  key.position.set(0, 1.4, 0.6);
  scene.add(key);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: 0x05050a, roughness: 0.5, metalness: 0.3 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const circleMat = new THREE.MeshBasicMaterial({ map: circleTexture(stage), color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const circle = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), circleMat);
  circle.rotation.x = -Math.PI / 2;
  circle.position.y = 0.01;
  scene.add(circle);
  const outerMat = circleMat.clone();
  const outer = new THREE.Mesh(circle.geometry, outerMat);
  outer.rotation.x = -Math.PI / 2;
  outer.scale.setScalar(1.6);
  outer.position.y = 0.008;
  scene.add(outer);
  // The glow where she stands.
  const halo = glowSprite(glow, color, 5, 0.35);
  halo.position.set(0, 1.6, -0.3);
  scene.add(halo);

  const pillar = createPillar(final, 0.9, 16);
  pillar.mesh.visible = false;
  scene.add(pillar.mesh);
  const wave = createShockwave(final);
  wave.mesh.rotation.x = -Math.PI / 2;
  wave.mesh.position.y = 0.05;
  scene.add(wave.mesh);
  const wave2 = createShockwave(0xffffff);
  wave2.mesh.position.set(0, 1.6, 0);
  scene.add(wave2.mesh);
  const rays = createRays(final, rarity === 5 ? 18 : 12);
  rays.mesh.scale.setScalar(34);
  rays.material.uniforms.uUpper.value = 1;
  scene.add(rays.mesh);
  const behind = new THREE.Vector3();

  const scale = rarity === 5 ? 1 : rarity === 4 ? 0.6 : rarity === 3 ? 0.35 : 0.25;
  // A fizz of sparks with every tick.
  const tickSparks = createBurst(stage, { count: 50, colors: [0xffffff, start], speed: [1.5, 3.5], life: [0.3, 0.6], size: [0.04, 0.1], drag: 2, texture: sparkle, seed: 3 });
  tickSparks.points.position.set(0, 1.6, 0);
  scene.add(tickSparks.points);
  const sparks = createBurst(stage, { count: 900 * scale, colors: [final, 0xffffff, final.clone().lerp(new THREE.Color(0xffffff), 0.5)], speed: [3, 11], life: [0.8, 2.2], size: [0.06, 0.22], drag: 1.6, gravity: 1.2, texture: soft, seed: 9, twinkle: true });
  sparks.points.position.set(0, 1.6, 0);
  scene.add(sparks.points);
  const fountain = createBurst(stage, { count: 500 * scale, colors: [final, 0xffffff], speed: [4, 9], life: [1.4, 2.6], size: [0.08, 0.2], shape: 'up', gravity: 5, drag: 0.4, stagger: 1.2, texture: sparkle, seed: 11, twinkle: true });
  scene.add(fountain.points);
  const glitter =
    rarity === 5
      ? createDrift(stage, { count: 420, box: [14, 10, 10], color: 0xffd77a, size: [0.07, 0.16], wind: [0.05, -0.45, 0], sway: 0.5, texture: sparkle, opacity: 0 })
      : null;
  if (glitter) {
    glitter.points.position.set(0, 4, 0);
    scene.add(glitter.points);
  }

  scene.add(camera);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), flashMat);
  flash.position.z = -0.5;
  flash.renderOrder = 999;
  camera.add(flash);

  let tick = -2;
  let tickAt = -10;
  let lockedAt = -1;
  let now = 0;
  let spin = 0;
  const apply = (p: RevealParams) => {
    if (p.tick !== tick) {
      tick = p.tick;
      tickAt = now;
      if (tick >= 0) tickSparks.fire(now);
    }
    if (p.locked && lockedAt < 0) {
      lockedAt = now;
      sparks.fire(now);
      fountain.fire(now + 0.1);
      pillar.mesh.visible = true;
    }
  };

  stage.setBloom(rarity === 5 ? 0.75 : rarity === 4 ? 0.65 : 0.55, 0.4, 0.8);
  stage.onFrame((t, dt) => {
    now = t;
    const locked = lockedAt >= 0;
    const speed = locked ? 0 : reelSpeed(tick);
    const pulse = Math.max(0, 1 - (t - tickAt) / 0.18);
    // The colour creeps towards the rarity's own as the reel slows, and is it when it stops.
    const slowing = clamp01((tick - (REEL.ticks.length - 9)) / 8);
    color.copy(start).lerp(final, locked ? 1 : slowing * 0.7);
    circleMat.color.copy(color);
    outerMat.color.copy(color);
    key.color.copy(color);
    halo.material.color.copy(color);
    sky.material.uniforms.uGlow.value.copy(color);

    spin += dt * (0.25 + speed * 2.2);
    circle.rotation.z = spin;
    outer.rotation.z = -spin * 0.5;
    circleMat.opacity = 0.45 + pulse * 0.45 + (locked ? 0.2 : 0);
    outerMat.opacity = circleMat.opacity * 0.45;
    halo.material.opacity = 0.25 + pulse * 0.3 + slowing * 0.15;
    halo.scale.setScalar(4.5 + pulse * 0.8);
    key.intensity = 10 + pulse * 12;
    sky.material.uniforms.uGlowAmount.value = 0.06 + slowing * 0.1;
    rays.material.uniforms.uTime.value = spin * 3;
    rays.material.uniforms.uOpacity.value = locked ? 0 : 0.08 + speed * 0.1;

    const k = locked ? t - lockedAt : 0;
    if (locked) {
      flashMat.opacity = Math.max(0, 1 - k / (rarity === 5 ? 0.6 : 0.4)) * (rarity === 3 || !rarity ? 0.55 : 0.8);
      const rise = easeOutExpo(clamp01(k / 0.5));
      pillar.mesh.scale.set(0.3 + rise * 0.7, rise, 0.3 + rise * 0.7);
      pillar.material.uniforms.uOpacity.value = (rarity ? 0.55 : 0.3) * Math.min(1, k * 4) * (1 - 0.45 * phase(k, 0.25, 1.2));
      pillar.material.uniforms.uTime.value = t;
      const w = easeOutCubic(clamp01(k / 1.1));
      wave.mesh.scale.setScalar(1 + w * 18);
      wave.material.uniforms.uOpacity.value = (1 - w) * 1.3;
      const w2 = easeOutCubic(clamp01(k / 0.6));
      wave2.mesh.scale.setScalar(1 + w2 * 9);
      wave2.mesh.lookAt(camera.position);
      wave2.material.uniforms.uOpacity.value = (1 - w2) * 0.9;
      rays.material.uniforms.uOpacity.value = rarity && rarity >= 4 ? easeOutCubic(clamp01(k / 0.8)) * (rarity === 5 ? 0.4 : 0.28) : 0.06;
      key.intensity = 22 * Math.max(0.35, 1 - k);
      if (glitter) glitter.material.uniforms.uOpacity.value = clamp01((k - 0.2) * 2);
    } else flashMat.opacity = pulse * 0.05;

    // The camera: a slow orbit, closing in as the reel slows; the stop kicks it back.
    const orbit = t * 0.1;
    const dist = locked ? lerp(6.2, 8.2, easeOutExpo(clamp01(k / 0.9))) : lerp(8.2, 6.2, slowing);
    camera.position.set(Math.sin(orbit) * dist, 1.9, Math.cos(orbit) * dist);
    const quake = locked ? (rarity === 5 ? shake(k, 0.9, 0.16) : rarity === 4 ? shake(k, 0.5, 0.06) : { x: 0, y: 0 }) : { x: pulse * 0.01, y: 0 };
    camera.position.x += quake.x;
    camera.position.y += quake.y;
    camera.fov = (locked ? 40 + (1 - easeOutCubic(clamp01(k / 0.7))) * 12 : 40) - pulse * 0.8;
    camera.updateProjectionMatrix();
    camera.lookAt(0, 1.6, 0);
    behind.set(-camera.position.x, 0, -camera.position.z).normalize().multiplyScalar(10);
    rays.mesh.position.set(behind.x, 1.2, behind.z);
    rays.mesh.lookAt(camera.position.x, 1.2, camera.position.z);

    dust.update(t);
    tickSparks.update(t);
    sparks.update(t);
    fountain.update(t);
    glitter?.update(t);
  });
  apply(first);
  return { update: apply };
};
