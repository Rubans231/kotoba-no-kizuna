import * as THREE from 'three';
import { clamp01, damp, easeInOutCubic, easeOutCubic, lerp, phase, rng } from '../../../lib/scene3d/easing';
import { createBurst, createCutout, createDrift, glowSprite, glowTexture, sparkleTexture } from '../engine/fx';
import type { Stage } from '../engine/stage';
import type { SceneFactory } from '../Scene3D';

export interface SellParams {
  /** The slide of the farewell, 0..5 (see SellScene). */
  step: number;
  /** Who is leaving: their pictures, the first few. */
  leaving: { name: string; image: string | null; sad: string | null }[];
}

/** Where the far lamp stands, where she stops and looks back. */
const FAR_Z = -17;

/** Rain: short streaks falling in a box round the camera, moved on the GPU. */
function createRain(stage: Stage, count: number) {
  const n = Math.round(count * stage.quality.particles);
  const random = rng(3);
  const pos = new Float32Array(n * 6);
  const seed = new Float32Array(n * 2);
  const end = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = (random() - 0.5) * 24;
    const y = random() * 12;
    const z = -random() * 30 + 6;
    pos.set([x, y, z, x, y, z], i * 6);
    const s = random();
    seed.set([s, s], i * 2);
    end.set([0, 1], i * 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geometry.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.35 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aSeed;
      attribute float aEnd;
      varying float vEnd;
      void main() {
        vec3 p = position;
        float speed = 14.0 + aSeed * 6.0;
        p.y = mod(p.y - uTime * speed, 12.0) - 0.5;
        // Slanted by the wind; the streak is the length of a frame's fall.
        p.x += p.y * 0.12;
        p.y += aEnd * 0.45;
        p.x += aEnd * 0.05;
        vEnd = aEnd;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vEnd;
      void main() {
        gl_FragColor = vec4(vec3(0.75, 0.82, 1.0), uOpacity * vEnd);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  return { lines, material };
}

/** A cone of light under a lamp, fading downward and at the edges. */
function lightCone(height: number, radius: number) {
  const geometry = new THREE.ConeGeometry(radius, height, 32, 1, true);
  geometry.translate(0, -height / 2, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xffc98a) }, uOpacity: { value: 0.07 } },
    vertexShader: /* glsl */ `
      varying float vY;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vY = -position.y / ${height.toFixed(2)};
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vY;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float edge = pow(abs(dot(vNormal, vView)), 1.5);
        gl_FragColor = vec4(uColor, (1.0 - vY) * edge * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  return { mesh: new THREE.Mesh(geometry, material), material };
}

/**
 * The farewell of a sale: a rainy street at night. A figure in a long coat
 * waits under a lamp; a pouch of shards changes hands; she walks off down
 * the street, stops under the last lamp, looks back, and is gone.
 */
export const sellScene: SceneFactory<SellParams> = async (stage, first) => {
  const { scene, camera } = stage;
  const random = rng(8);
  const glow = glowTexture(stage);
  const soft = glowTexture(stage, 0.4);
  const sparkle = sparkleTexture(stage);
  const WARM = new THREE.Color(0xffc98a);

  scene.background = new THREE.Color(0x07080f);
  scene.fog = new THREE.FogExp2(0x0b0e1a, 0.055);
  scene.add(new THREE.HemisphereLight(0x3a4a78, 0x05060a, 0.55));
  const moon = new THREE.DirectionalLight(0x6d84c8, 0.5);
  moon.position.set(-6, 10, -4);
  scene.add(moon);

  // Wet road: dark and glossy, with the lamps' reflections stretched on it.
  const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 60), new THREE.MeshStandardMaterial({ color: 0x0c0d12, roughness: 0.18, metalness: 0.55 }));
  road.rotation.x = -Math.PI / 2;
  road.position.z = -20;
  scene.add(road);
  for (const x of [-5.2, 5.2]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(2, 0.18, 60), new THREE.MeshStandardMaterial({ color: 0x16171e, roughness: 0.4, metalness: 0.3 }));
    walk.position.set(x, 0.09, -20);
    scene.add(walk);
  }

  // Buildings down both sides, with windows lit here and there.
  const buildings = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x0d0f17, roughness: 0.9 }), 16);
  const m = new THREE.Object3D();
  const windowPos: number[] = [];
  const windowCol: THREE.Color[] = [];
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const depth = 4 + random() * 3;
    const height = 6 + random() * 9;
    const z = 4 - Math.floor(i / 2) * 6.5;
    m.position.set(side * (7.8 + random()), height / 2, z);
    m.scale.set(4, height, depth * 1.4);
    m.updateMatrix();
    buildings.setMatrixAt(i, m.matrix);
    for (let f = 1; f < height / 1.6; f++) {
      for (let w = -1; w <= 1; w++) {
        if (random() > 0.3) continue;
        windowPos.push(side * 5.78, f * 1.6, z + w * 1.6);
        windowCol.push(random() > 0.3 ? new THREE.Color(0xffb869).multiplyScalar(0.55 + random() * 0.3) : new THREE.Color(0x8fb4ff).multiplyScalar(0.45));
      }
    }
  }
  scene.add(buildings);
  // Lit windows: panes facing the street, the fog taking the far ones.
  const windows = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55, 0.8), new THREE.MeshBasicMaterial({ color: 0xffffff }), windowCol.length);
  windowCol.forEach((c, i) => {
    m.position.set(windowPos[i * 3], windowPos[i * 3 + 1], windowPos[i * 3 + 2]);
    m.scale.set(1, 1, 1);
    m.rotation.set(0, windowPos[i * 3] > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
    m.updateMatrix();
    windows.setMatrixAt(i, m.matrix);
    windows.setColorAt(i, c);
  });
  scene.add(windows);

  // Street lamps, with their cone of light in the rain and a puddle of it below.
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1a1b20, metalness: 0.6, roughness: 0.4 });
  const lampAt = [
    { x: 3.4, z: -1.5 },
    { x: -3.4, z: -8 },
    { x: 2.2, z: FAR_Z },
  ];
  const lamps = lampAt.map(({ x, z }) => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 4.6, 10), postMat);
    post.position.y = 2.3;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), postMat);
    arm.position.set(-Math.sign(x) * 0.4, 4.55, 0);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.26, 16, 1, true), postMat);
    head.position.set(-Math.sign(x) * 0.85, 4.45, 0);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), bulbMat);
    bulb.position.set(-Math.sign(x) * 0.85, 4.33, 0);
    const halo = glowSprite(glow, WARM, 1.6, 0.7);
    halo.position.copy(bulb.position);
    const cone = lightCone(4.3, 1.7);
    cone.mesh.position.copy(bulb.position);
    const light = new THREE.SpotLight(0xffc98a, 26, 9, 0.6, 0.55, 1.4);
    light.position.copy(bulb.position);
    light.target.position.set(bulb.position.x, 0, 0);
    // The lamp's pool of light on the wet road.
    const puddle = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: glow, color: WARM, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(bulb.position.x, 0.02, 0);
    group.add(post, arm, head, bulb, halo, cone.mesh, light, light.target, puddle);
    scene.add(group);
    return { group, light, halo, cone, bulbMat, puddle };
  });

  const rain = createRain(stage, 2600);
  scene.add(rain.lines);
  // Mist along the ground: it hides where the pictures meet the road.
  const mist = createDrift(stage, { count: 140, box: [10, 0.5, 26], color: 0x6a769c, size: [2.2, 3.6], wind: [0.12, 0, 0.02], sway: 0.6, texture: soft, opacity: 0.07, blending: THREE.NormalBlending });
  mist.points.position.set(0, 0.2, -8);
  scene.add(mist.points);

  // The figure: a long coat, a hat pulled low, eyes that catch the light, a cigarette.
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x0b0a0e, roughness: 0.7 });
  const figure = new THREE.Group();
  const coat = new THREE.Mesh(
    new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.38, 0.5], [0.3, 1.2], [0.27, 1.45], [0.3, 1.55], [0.12, 1.62], [0, 1.63]].map(([x, y]) => new THREE.Vector2(x, y)), 20),
    coatMat,
  );
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), coatMat);
  head.position.y = 1.78;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.025, 24), coatMat);
  brim.position.y = 1.86;
  brim.rotation.x = 0.12;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.18, 20), coatMat);
  crown.position.y = 1.96;
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd36b });
  const eyes = [-0.05, 0.05].map((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), eyeMat);
    eye.position.set(x, 1.79, 0.13);
    return eye;
  });
  const eyeGlow = glowSprite(glow, 0xffc04d, 0.28, 0.8);
  eyeGlow.position.set(0, 1.79, 0.14);
  const ember = glowSprite(glow, 0xff5a1e, 0.12, 1);
  ember.position.set(0.1, 1.7, 0.18);
  const smoke = createDrift(stage, { count: 30, box: [0.5, 1.2, 0.5], color: 0x9aa0b8, size: [0.2, 0.45], wind: [0.05, 0.35, 0], sway: 0.15, texture: soft, opacity: 0.12, blending: THREE.NormalBlending });
  smoke.points.position.set(0.12, 2.3, 0.18);
  figure.add(coat, head, brim, crown, ...eyes, eyeGlow, ember, smoke.points);
  figure.position.set(2.3, 0.18, -2.2);
  figure.rotation.y = -0.5;
  scene.add(figure);

  // The pouch, and the shards sparkling out of it.
  const pouch = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 1), new THREE.MeshStandardMaterial({ color: 0x5a3a1e, roughness: 0.8 }));
  pouch.scale.set(1, 1.2, 1);
  pouch.visible = false;
  scene.add(pouch);
  const shardBurst = createBurst(stage, { count: 140, colors: [0x8ab4f8, 0xc8e0ff, 0xffffff], speed: [0.6, 2], life: [0.8, 1.6], size: [0.04, 0.1], shape: 'up', gravity: 1.5, drag: 1.2, stagger: 0.6, texture: sparkle, seed: 2, twinkle: true });
  scene.add(shardBurst.points);

  // Those who leave: pictures standing in the street, lit by the lamps.
  const leaving = await Promise.all(
    first.leaving.slice(0, 3).map(async (who) => {
      const texture = who.image ? await stage.loadTexture(who.image).catch(() => null) : null;
      const sad = who.sad ? await stage.loadTexture(who.sad).catch(() => null) : null;
      return { who, texture, sad };
    }),
  );
  const people = leaving.map(({ texture, sad }, i) => {
    const group = new THREE.Group();
    let cut: ReturnType<typeof createCutout> | null = null;
    if (texture) {
      cut = createCutout(texture, 2.1);
      cut.mesh.position.y = -0.45;
      group.add(cut.mesh);
    } else {
      // No picture: a figure of light.
      const ghost = glowSprite(glow, 0xcfd8ff, 1.6, 0.6);
      ghost.scale.set(0.9, 1.9, 1);
      ghost.position.y = 0.95;
      group.add(ghost);
    }
    group.position.set(-0.6 - i * 0.9, 0, -1.4 - i * 0.5);
    scene.add(group);
    const tear = glowSprite(glow, 0xbfe4ff, 0.09, 0);
    scene.add(tear);
    return { group, cut, texture, sad, tear, start: group.position.clone() };
  });

  let step = -1;
  let stepAt = 0;
  let now = 0;
  const camPos = new THREE.Vector3(0, 1.7, 6.5);
  const camLook = new THREE.Vector3(1, 1.5, -2);
  let fov = 42;
  let handed = false;

  const apply = (p: SellParams) => {
    if (p.step !== step) {
      step = p.step;
      stepAt = now;
      if (step === 1 && !handed) {
        handed = true;
        shardBurst.fire(now + 0.5);
      }
    }
  };

  stage.onFrame((t, dt) => {
    now = t;
    const k = t - stepAt;
    const s = Math.min(step, 5);

    // Where the camera wants to be, for each slide.
    const goal = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 42 };
    const her = people[0]?.group.position ?? new THREE.Vector3(-0.6, 0, -1.4);
    if (s <= 0) {
      goal.pos.set(lerp(-0.4, 0.2, clamp01(k / 2.6)), 1.7, lerp(6.5, 5.2, clamp01(k / 2.6)));
      goal.look.set(1.6, 1.55, -2.2);
    } else if (s === 1) {
      goal.pos.set(1.0, 1.6, 1.6);
      goal.look.set(2.0, 1.45, -2.2);
      goal.fov = 38;
    } else if (s === 2) {
      goal.pos.set(0.3, 1.8, 4.2);
      goal.look.set(0.4, 1.3, -2.5);
    } else if (s === 3) {
      // Behind them, as they go.
      goal.pos.set(0.2, 1.9, her.z + 6.5);
      goal.look.set(her.x, 1.2, her.z - 4);
    } else if (s === 4) {
      goal.pos.set(0.6, 1.6, FAR_Z + 5.2);
      goal.look.set(her.x, 1.3, her.z);
      goal.fov = lerp(36, 25, easeInOutCubic(clamp01(k / 2)));
    } else {
      goal.pos.set(0.5, 1.65, FAR_Z + 6);
      goal.look.set(0.5, 1.4, FAR_Z - 2);
      goal.fov = 30;
    }
    camPos.lerp(goal.pos, damp(s === 1 ? 0.35 : 0.6, dt));
    camLook.lerp(goal.look, damp(0.4, dt));
    fov += (goal.fov - fov) * damp(0.5, dt);
    camera.position.copy(camPos);
    camera.position.y += Math.sin(t * 0.8) * 0.02;
    camera.lookAt(camLook);
    camera.fov = fov;
    camera.updateProjectionMatrix();

    // The figure: eyes blink now and then; it takes her and walks her off, then drops back into the dark.
    const blink = Math.sin(t * 1.3) > 0.97 ? 0 : 1;
    eyeMat.color.setRGB(1 * blink, 0.83 * blink, 0.42 * blink);
    eyeGlow.material.opacity = 0.8 * blink;
    ember.material.opacity = 0.7 + Math.sin(t * 2.2) * 0.3;
    ember.scale.setScalar(0.1 + Math.max(0, Math.sin(t * 2.2)) * 0.06);
    smoke.update(t);
    if (s >= 2) {
      figure.rotation.y += (-2.4 - figure.rotation.y) * damp(0.6, dt);
      const walkK = s === 2 ? easeInOutCubic(clamp01(k / 2.8)) * 0.2 : s === 3 ? 0.2 + easeInOutCubic(clamp01(k / 3.4)) * 0.8 : 1;
      figure.position.set(lerp(2.3, 3.4, walkK), 0.18 + Math.abs(Math.sin(t * 5)) * 0.02 * (s === 3 ? 1 : 0), lerp(-2.2, FAR_Z + 1.5, walkK));
      const fade = s >= 4 ? clamp01(k / 1.5) : 0;
      coatMat.opacity = 1 - fade;
      coatMat.transparent = fade > 0;
      eyeGlow.material.opacity *= 1 - fade;
    }

    // The pouch: from the figure's hand, an arc to the camera.
    if (s === 1) {
      const p = clamp01((k - 0.3) / 1.1);
      pouch.visible = p > 0 && p < 1;
      pouch.position.set(lerp(2.05, 0.8, easeOutCubic(p)), 1.2 + Math.sin(p * Math.PI) * 0.45, lerp(-1.9, 1.3, easeOutCubic(p)));
      pouch.rotation.set(p * 6, p * 4, 0);
      shardBurst.points.position.copy(pouch.position);
    } else pouch.visible = false;
    shardBurst.update(t);

    // She, and any others: walk away together; at the far lamp she turns, and then she's gone.
    people.forEach((p, i) => {
      const g = p.group;
      const delay = i * 0.25;
      let walkK = 0;
      if (s === 2) walkK = easeInOutCubic(clamp01((k - 0.8 - delay) / 2)) * 0.12;
      else if (s === 3) walkK = 0.12 + easeInOutCubic(clamp01((k - delay) / 3.2)) * 0.88;
      else if (s >= 4) walkK = 1;
      const target = new THREE.Vector3(1.2 - i * 0.8, 0, FAR_Z + 0.6 - i * 0.6);
      g.position.lerpVectors(p.start, target, walkK);
      const walking = (s === 3 && walkK < 1) || (s === 2 && walkK > 0.01);
      g.position.y = walking ? Math.abs(Math.sin(t * 6 + i)) * 0.05 : 0;
      g.rotation.z = walking ? Math.sin(t * 6 + i) * 0.02 : 0;
      // Facing the camera round the vertical.
      g.rotation.y = Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z);
      if (p.cut) {
        const u = p.cut.material.uniforms;
        // Walking away she is only a shape against the light; when she looks back, the lamp finds her face.
        const lookBack = s >= 4 ? easeOutCubic(clamp01(k / 0.8)) : 0;
        const shade = s === 3 ? lerp(0.55, 0.12, clamp01(k / 1.5)) : s >= 4 ? lerp(0.12, 0.85, lookBack) : s === 2 ? 0.55 : 0.75;
        u.uTint.value.setRGB(shade, shade * 0.95, shade * 0.9);
        u.uRim.value.copy(WARM).multiplyScalar(s >= 3 ? 0.6 : 0.25);
        if (s >= 4 && p.sad && u.uMap.value !== p.sad) u.uMap.value = p.sad;
        // In the 2D scene she turned by mirroring; a sad face needs no mirror.
        u.uFlip.value = s >= 4 && !p.sad ? 1 : 0;
        u.uOpacity.value = s >= 5 ? 1 - easeInOutCubic(clamp01(k / 1.6)) : 1;
      }
      // A tear, once, when she looks back.
      if (i === 0 && s === 4) {
        const tk = phase(k, 1.0, 2.6);
        p.tear.material.opacity = tk > 0 && tk < 1 ? Math.sin(tk * Math.PI) : 0;
        p.tear.position.set(g.position.x + 0.05, 1.55 - tk * 0.35, g.position.z + 0.2);
      } else p.tear.material.opacity = 0;
    });

    // The far lamp, after she's gone: a flicker, then dark.
    const last = lamps[2];
    const off = s >= 5 ? phase(k, 0.9, 1.4) : 0;
    const flick = s >= 5 && k > 0.5 && k < 1.1 ? (Math.sin(k * 80) > 0 ? 1 : 0.2) : 1;
    const level = (1 - off) * flick;
    last.light.intensity = 26 * level;
    last.halo.material.opacity = 0.7 * level;
    last.cone.material.uniforms.uOpacity.value = 0.07 * level;
    last.bulbMat.color.setRGB(level, level * 0.88, level * 0.7);
    (last.puddle.material as THREE.MeshBasicMaterial).opacity = 0.16 * level;

    rain.material.uniforms.uTime.value = t;
    mist.update(t);
  });

  stage.setBloom(0.6, 0.5, 0.8);
  apply(first);
  return { update: apply };
};
