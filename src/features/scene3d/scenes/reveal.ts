import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clamp01, easeInQuad, easeOutBack, easeOutCubic, easeOutExpo, lerp, phase, rng, shake } from '../../../lib/scene3d/easing';
import { ITEM_REVEAL_S, RARITY_HEX, REVEAL_TIMING } from '../../../lib/scene3d/timelines';
import { createBurst, createDrift, createPillar, createRays, createShockwave, createSky, glowSprite, glowTexture, sparkleTexture, starTexture } from '../engine/fx';
import type { Stage } from '../engine/stage';
import type { SceneFactory } from '../Scene3D';

export interface RevealParams {
  /** null: not a companion, a short sparkle. */
  rarity: 3 | 4 | 5 | null;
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
  // Two interlaced triangles.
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

/**
 * The reveal: a crystal charges on a magic circle, changes colour if the pull
 * is rarer than it first looked, and bursts into a pillar of light, a
 * shockwave and the stars of the rarity. Bigger and longer the rarer.
 */
export const revealScene: SceneFactory<RevealParams> = (stage, { rarity }) => {
  const { scene, camera } = stage;
  const high = stage.quality.tier === 'high';
  const timing = rarity ? REVEAL_TIMING[rarity] : { charge: 0.35, tease: null, total: ITEM_REVEAL_S };
  const final = new THREE.Color(rarity ? RARITY_HEX[rarity] : 0x7fe0c8);
  const start = new THREE.Color(rarity && rarity > 3 ? RARITY_HEX[3] : final);
  const color = start.clone();
  const random = rng(rarity ?? 7);

  const glow = glowTexture(stage);
  const soft = glowTexture(stage, 0.4);
  const sparkle = sparkleTexture(stage);
  const starTex = starTexture(stage);

  // Sky and dust.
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
  const key = new THREE.PointLight(color, 30, 18, 2);
  key.position.set(0, 1.2, 0);
  scene.add(key);
  const rimLight = new THREE.DirectionalLight(0x8899ff, 0.8);
  rimLight.position.set(-4, 5, -6);
  scene.add(rimLight);

  // The floor: dark glassy disc, with the circle glowing on it.
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: 0x05050a, roughness: 0.5, metalness: 0.3 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const circleMat = new THREE.MeshBasicMaterial({ map: circleTexture(stage), color, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false });
  const circle = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), circleMat);
  circle.rotation.x = -Math.PI / 2;
  circle.position.y = 0.01;
  scene.add(circle);
  const circleOuter = circle.clone();
  circleOuter.material = circleMat.clone();
  circleOuter.scale.setScalar(1.6);
  circleOuter.position.y = 0.008;
  scene.add(circleOuter);

  // The crystal, floating over the circle.
  const crystalMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, metalness: 0.2, roughness: 0.12, flatShading: true, transparent: true });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), crystalMat);
  crystal.scale.set(1, 1.55, 1);
  const crystalGroup = new THREE.Group();
  crystalGroup.position.set(0, 1.45, 0);
  crystalGroup.add(crystal);
  const core = glowSprite(glow, color, 2.4, 0.6);
  crystalGroup.add(core);
  scene.add(crystalGroup);
  const orbiters = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const o = glowSprite(sparkle, 0xffffff, 0.35, 0.9);
    o.userData.phase = (i / 3) * Math.PI * 2;
    orbiters.add(o);
  }
  crystalGroup.add(orbiters);

  // What the burst makes.
  const pillar = createPillar(final, 0.7, 16);
  pillar.mesh.visible = false;
  scene.add(pillar.mesh);
  const wave = createShockwave(final);
  wave.mesh.rotation.x = -Math.PI / 2;
  wave.mesh.position.y = 0.05;
  scene.add(wave.mesh);
  const wave2 = createShockwave(0xffffff);
  wave2.mesh.position.copy(crystalGroup.position);
  scene.add(wave2.mesh);
  const rays = createRays(final, rarity === 5 ? 18 : 12);
  rays.mesh.scale.setScalar(34);
  rays.material.uniforms.uUpper.value = 1;
  const behind = new THREE.Vector3();
  scene.add(rays.mesh);

  const scale = rarity === 5 ? 1 : rarity === 4 ? 0.6 : rarity === 3 ? 0.35 : 0.25;
  const implode = createBurst(stage, { count: 260 * scale + 60, colors: [0xffffff, start], speed: [0, 0], life: [0.5, 0.9], size: [0.08, 0.2], shape: 'in', radius: 3.2, stagger: Math.max(0.1, timing.charge - 0.6), texture: soft, seed: 5 });
  implode.points.position.copy(crystalGroup.position);
  scene.add(implode.points);
  const sparks = createBurst(stage, { count: 900 * scale, colors: [final, 0xffffff, final.clone().lerp(new THREE.Color(0xffffff), 0.5)], speed: [3, 11], life: [0.8, 2.2], size: [0.06, 0.22], drag: 1.6, gravity: 1.2, texture: soft, seed: 9, twinkle: true });
  sparks.points.position.copy(crystalGroup.position);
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

  // Shards of the crystal: a few dozen, moved on the CPU.
  const shardCount = rarity ? 18 + rarity * 6 : 10;
  const shardMat = new THREE.MeshStandardMaterial({ color: final, emissive: final, emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.1, flatShading: true });
  const shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.14, 0), shardMat, shardCount);
  shards.visible = false;
  const shardData = Array.from({ length: shardCount }, () => ({
    v: new THREE.Vector3(random() * 2 - 1, random() * 1.4 - 0.2, random() * 2 - 1).normalize().multiplyScalar(3 + random() * 5),
    axis: new THREE.Vector3(random(), random(), random()).normalize(),
    spin: 4 + random() * 10,
    size: 0.5 + random() * 1.2,
  }));
  scene.add(shards);

  // The stars of the rarity, in an arc at the top of the view. They ride
  // with the camera, so the orbit never moves them off centre.
  const stars: { star: THREE.Sprite; halo: THREE.Sprite }[] = [];
  const starRow = new THREE.Group();
  starRow.position.set(0, 0.62, -3);
  const n = rarity ?? 0;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.34;
    const halo = glowSprite(glow, final, 0.001, 0.55);
    halo.position.set(x, -Math.abs(x) * 0.12, -0.01);
    // Solid, not additive: they must read over the light behind them.
    const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, color: final, transparent: true, depthTest: false, toneMapped: false }));
    star.renderOrder = 10;
    star.position.set(x, -Math.abs(x) * 0.12, 0);
    star.scale.setScalar(0.001);
    stars.push({ star, halo });
    starRow.add(halo, star);
  }

  // A white flash in front of the camera.
  scene.add(camera);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), flashMat);
  flash.position.z = -0.5;
  flash.renderOrder = 999;
  camera.add(flash);
  camera.add(starRow);

  const target = new THREE.Vector3(0, 1.5, 0);
  let t0 = -1;
  const tmp = new THREE.Object3D();
  const burstAt = timing.charge;
  let fired = false;
  stage.setBloom(rarity === 5 ? 0.75 : rarity === 4 ? 0.65 : 0.55, 0.4, 0.8);

  stage.onFrame((now) => {
    if (t0 < 0) {
      t0 = now;
      implode.fire(now);
    }
    const t = now - t0;
    const charge = clamp01(t / burstAt);
    const after = t - burstAt;

    // The colour: the lowest rarity's, turning to the true one at the tease.
    if (timing.tease !== null) {
      const k = easeOutCubic(phase(t, timing.tease, timing.tease + 0.25));
      color.copy(start).lerp(final, k);
    }
    crystalMat.color.copy(color);
    crystalMat.emissive.copy(color);
    core.material.color.copy(color);
    key.color.copy(color);
    circleMat.color.copy(color);
    (circleOuter.material as THREE.MeshBasicMaterial).color.copy(color);

    // Charging: the crystal spins faster, the circle lights up.
    crystalMat.emissiveIntensity = 0.25 + easeInQuad(charge) * 1.3;
    core.material.opacity = 0.25 + charge * 0.45;
    core.scale.setScalar(1.4 + charge * 1.6 + Math.sin(t * 30) * 0.08 * charge);
    // Spin speed 1.2 + 22·charge²: its angle is the integral of that.
    crystal.rotation.y = 1.2 * t + (22 * burstAt * charge ** 3) / 3;
    crystalGroup.position.y = 1.45 + Math.sin(t * 2.2) * 0.06;
    crystalGroup.scale.setScalar(0.6 + easeOutBack(phase(t, 0, 0.5)) * 0.4 + charge * 0.15);
    key.intensity = 8 + charge * 18;
    sky.material.uniforms.uGlow.value.copy(color);
    sky.material.uniforms.uGlowAmount.value = 0.05 + charge * 0.12;
    circleMat.opacity = Math.min(0.9, charge * 1.1) * (fired ? Math.max(0.45, 1 - after * 0.3) : 1);
    (circleOuter.material as THREE.MeshBasicMaterial).opacity = circleMat.opacity * 0.45;
    circle.rotation.z = t * 0.25 + easeInQuad(charge) * 2.5;
    circleOuter.rotation.z = -t * 0.12;
    orbiters.children.forEach((o) => {
      const a = o.userData.phase + t * (2 + charge * 9);
      o.position.set(Math.cos(a) * 1.05, Math.sin(a * 1.3) * 0.5, Math.sin(a) * 1.05);
    });

    // The tease: a jolt and a flash when the colour changes.
    if (timing.tease !== null) {
      const jolt = phase(t, timing.tease, timing.tease + 0.3);
      if (jolt > 0 && jolt < 1) flashMat.opacity = Math.max(flashMat.opacity, (1 - jolt) * 0.35);
    }

    // The burst.
    if (after >= 0 && !fired) {
      fired = true;
      sparks.fire(now);
      fountain.fire(now + 0.1);
      crystal.visible = false;
      orbiters.visible = false;
      shards.visible = true;
      pillar.mesh.visible = true;
    }
    if (fired) {
      const k = after;
      flashMat.opacity = Math.max(0, 1 - k / (rarity === 5 ? 0.6 : 0.4)) * (rarity === 3 ? 0.6 : 0.85);
      core.material.opacity = Math.max(0, 1 - k * 1.4) * 0.8;
      core.scale.setScalar(3 + easeOutExpo(clamp01(k * 2)) * 4);
      sky.material.uniforms.uGlowAmount.value = 0.17 + 0.25 * Math.max(0, 1 - k / 1.5);
      const rise = easeOutExpo(clamp01(k / 0.5));
      pillar.mesh.scale.set(0.3 + rise * 0.7 + Math.sin(now * 12) * 0.02, rise, 0.3 + rise * 0.7);
      // Bright as it rises, then it settles so the stars stand out.
      pillar.material.uniforms.uOpacity.value = (rarity ? 0.6 : 0.3) * Math.min(1, k * 4) * (1 - 0.45 * phase(k, 0.25, 1.2));
      pillar.material.uniforms.uTime.value = now;
      const w = easeOutCubic(clamp01(k / 1.1));
      wave.mesh.scale.setScalar(1 + w * 18);
      wave.material.uniforms.uOpacity.value = (1 - w) * 1.3;
      const w2 = easeOutCubic(clamp01(k / 0.6));
      wave2.mesh.scale.setScalar(1 + w2 * 9);
      wave2.mesh.lookAt(camera.position);
      wave2.material.uniforms.uOpacity.value = (1 - w2) * 0.9;
      rays.material.uniforms.uOpacity.value = rarity && rarity >= 4 ? easeOutCubic(clamp01(k / 0.8)) * (rarity === 5 ? 0.4 : 0.28) : 0;
      rays.material.uniforms.uTime.value = now;
      key.intensity = 22 * Math.max(0.35, 1 - k);
      // Shards fly out, slowing, falling and spinning.
      shardData.forEach((d, i) => {
        const drag = (1 - Math.exp(-2.2 * k)) / 2.2;
        tmp.position.copy(crystalGroup.position).addScaledVector(d.v, drag);
        tmp.position.y -= 1.6 * k * k;
        tmp.quaternion.setFromAxisAngle(d.axis, k * d.spin);
        tmp.scale.setScalar(d.size * Math.max(0, 1 - k / 1.6));
        tmp.updateMatrix();
        shards.setMatrixAt(i, tmp.matrix);
      });
      shards.instanceMatrix.needsUpdate = true;
      // The stars pop in one after another.
      stars.forEach(({ star, halo }, i) => {
        const p = phase(k, 0.3 + i * 0.13, 0.75 + i * 0.13);
        const size = easeOutBack(p, 2.4) * 0.3 + Math.sin(now * 3 + i) * 0.008 * p;
        star.scale.setScalar(size);
        star.material.rotation = (1 - p) * -1.5;
        halo.scale.setScalar(size * 2.6);
        halo.material.opacity = 0.5 * p + (1 - p) * p * 2;
      });
      if (glitter) (glitter.material.uniforms.uOpacity.value = clamp01((k - 0.2) * 2));
    }

    // The camera: in close while it charges, kicked back by the burst, then a slow orbit.
    const orbit = t * 0.12;
    const dist = fired ? lerp(4.6, 8.2, easeOutExpo(clamp01(after / 0.9))) + after * 0.12 : lerp(7.6, 4.6, easeOutCubic(charge));
    const height = fired ? lerp(1.6, 2.3, easeOutCubic(clamp01(after))) : lerp(2.4, 1.6, charge);
    camera.position.set(Math.sin(orbit) * dist, height, Math.cos(orbit) * dist);
    const quake = rarity === 5 ? shake(after, 0.9, 0.18) : rarity === 4 ? shake(after, 0.5, 0.07) : { x: 0, y: 0 };
    const tremble = charge * (rarity === 5 ? 0.025 : 0.01);
    camera.position.x += quake.x + Math.sin(t * 61) * tremble;
    camera.position.y += quake.y + Math.cos(t * 53) * tremble;
    camera.fov = fired ? 40 + (1 - easeOutCubic(clamp01(after / 0.7))) * 14 : 40 - charge * 4;
    camera.updateProjectionMatrix();
    camera.lookAt(target.x, fired ? lerp(1.5, 2.1, easeOutCubic(clamp01(after))) : target.y, target.z);
    // The rays stay behind the pillar from wherever the camera is.
    behind.set(-camera.position.x, 0, -camera.position.z).normalize().multiplyScalar(10);
    rays.mesh.position.set(behind.x, 1.2, behind.z);
    rays.mesh.lookAt(camera.position.x, 1.2, camera.position.z);

    dust.update(now);
    implode.update(now);
    sparks.update(now);
    fountain.update(now);
    glitter?.update(now);
  });

  return { update: () => {} };
};
