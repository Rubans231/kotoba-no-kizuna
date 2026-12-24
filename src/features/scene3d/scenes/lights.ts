import * as THREE from 'three';
import { clamp01, damp, easeInOutCubic, easeInQuad, easeOutCubic, lerp, rng, shake } from '../../../lib/scene3d/easing';
import { createBurst, createDrift, createGlows, createSky, glowSprite, glowTexture, sparkleTexture } from '../engine/fx';
import type { SceneFactory } from '../Scene3D';

export interface LightsParams {
  /** The slide: which light is on and how far along the street the player is (0..1). */
  slide: { id: string; light: 'green' | 'red'; progress: number; fail?: 'caught' | 'portal' | 'back' };
  /** The event's two colours. */
  colors: [string, string];
  /** The slides are over and what was pulled is being made: stand at the gate. */
  waiting: boolean;
}

/** Where the street starts and the gate stands. */
const START_Z = 2;
const END_Z = -29;
const GATE_Z = -40;
const GREEN = new THREE.Color(0x3dff8a);
const RED = new THREE.Color(0xff2b3a);
const GOLD = new THREE.Color(0xffd166);

/** Stone paving: slabs with grout, a little noise. */
function paving(): THREE.CanvasTexture {
  const s = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const random = rng(21);
  ctx.fillStyle = '#15131a';
  ctx.fillRect(0, 0, s, s);
  const rows = 8;
  for (let r = 0; r < rows; r++) {
    const h = s / rows;
    const offset = (r % 2) * (s / 8);
    for (let c = -1; c < 5; c++) {
      const w = s / 4;
      const v = 38 + Math.floor(random() * 22);
      ctx.fillStyle = `rgb(${v},${v - 3},${v + 4})`;
      ctx.fillRect(c * w + offset + 3, r * h + 3, w - 6, h - 6);
    }
  }
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = `rgba(255,255,255,${random() * 0.04})`;
    ctx.fillRect(random() * s, random() * s, 2, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 16);
  texture.anisotropy = 8;
  return texture;
}

/** Awning cloth: stripes of the event's colour and white. */
function stripes(color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#f4efe6' : color;
    ctx.fillRect(i * 16, 0, 16, 16);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Red light, green light, at a summer-night festival: the player runs up a
 * street of stalls and lanterns towards a shrine gate, and a great lantern
 * over the gate watches. Green: run. Red: freeze, and hold your breath.
 */
export const lightsScene: SceneFactory<LightsParams> = (stage, first) => {
  const { scene, camera } = stage;
  const high = stage.quality.tier === 'high';
  const random = rng(99);
  const [c1, c2] = first.colors.map((c) => new THREE.Color(c));
  const glow = glowTexture(stage);
  const soft = glowTexture(stage, 0.4);
  const sparkle = sparkleTexture(stage);

  const sky = createSky(c2.clone().multiplyScalar(0.35), new THREE.Color(0x05040a), c1, 80);
  sky.material.uniforms.uGlowAmount.value = 0.3;
  scene.add(sky.mesh);
  scene.fog = new THREE.FogExp2(c2.clone().multiplyScalar(0.22), 0.022);

  const hemi = new THREE.HemisphereLight(c1.clone().lerp(new THREE.Color(0xffffff), 0.5), 0x1a0f08, 0.5);
  scene.add(hemi);
  // The watcher's light floods the street in its colour.
  const watchLight = new THREE.PointLight(RED, 60, 45, 1.6);
  watchLight.position.set(0, 7, GATE_Z + 1);
  scene.add(watchLight);
  // A warm light that comes along with the player, from the lanterns nearby.
  const near = new THREE.PointLight(0xffb067, 14, 14, 2);
  scene.add(near);

  // The street.
  const groundTex = stage.track(paving());
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(7, 70), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.55, metalness: 0.15 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -18;
  scene.add(ground);
  const sides = new THREE.Mesh(new THREE.PlaneGeometry(60, 70), new THREE.MeshStandardMaterial({ color: 0x0b0a10, roughness: 1 }));
  sides.rotation.x = -Math.PI / 2;
  sides.position.set(0, -0.01, -18);
  scene.add(sides);

  // Stalls: a counter, posts and a striped awning, down both sides.
  const stallCount = 9;
  const awningTex = stage.track(stripes(`#${c1.getHexString()}`));
  awningTex.wrapS = THREE.RepeatWrapping;
  const counters = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 1, 1.2), new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.8 }), stallCount * 2);
  const awnings = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 0.08, 1.8), new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.9, emissive: c1, emissiveIntensity: 0.08 }), stallCount * 2);
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x2b1c12 }), stallCount * 4);
  const backs = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 2.8, 0.1), new THREE.MeshStandardMaterial({ color: 0x1a1220, roughness: 1 }), stallCount * 2);
  const glowPos: number[] = [];
  const glowCol: THREE.Color[] = [];
  const m = new THREE.Object3D();
  let k = 0;
  for (let i = 0; i < stallCount; i++) {
    for (const side of [-1, 1]) {
      const z = START_Z - 3 - i * 4.2 + (side > 0 ? 1.6 : 0);
      const x = side * 4.2;
      m.position.set(x, 0.5, z);
      m.rotation.set(0, 0, 0);
      m.updateMatrix();
      counters.setMatrixAt(k, m.matrix);
      m.position.set(x + side * 0.2, 2.55, z);
      m.rotation.set(0, 0, side * -0.22);
      m.updateMatrix();
      awnings.setMatrixAt(k, m.matrix);
      m.position.set(x + side * 0.9, 1.4, z);
      m.rotation.set(0, Math.PI / 2, 0);
      m.updateMatrix();
      backs.setMatrixAt(k, m.matrix);
      for (const dz of [-1.3, 1.3]) {
        m.position.set(x - side * 0.6, 1.3, z + dz);
        m.rotation.set(0, 0, 0);
        m.updateMatrix();
        posts.setMatrixAt(k * 2 + (dz > 0 ? 1 : 0), m.matrix);
      }
      // The stall's own light, warm, over its counter.
      glowPos.push(x - side * 0.3, 1.6, z);
      glowCol.push(new THREE.Color(0xffa040).multiplyScalar(0.55));
      k++;
    }
  }
  for (const mesh of [counters, awnings, posts, backs]) scene.add(mesh);

  // Lanterns on strings down both sides, alternately warm and the event's colour.
  const lanternCount = 30;
  const lanternGeo = new THREE.SphereGeometry(0.24, 14, 10);
  lanternGeo.scale(1, 1.25, 1);
  // Unlit: a lantern is its own light, in its own colour.
  const lanterns = new THREE.InstancedMesh(lanternGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), lanternCount * 2);
  const wire: number[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < lanternCount; i++) {
      const z = START_Z + 2 - i * 1.45;
      const sag = Math.sin((i % 5) / 5 * Math.PI) * 0.25;
      const y = 3.6 - sag;
      const x = side * 2.9;
      m.position.set(x, y, z);
      m.rotation.set(0, 0, 0);
      m.updateMatrix();
      const index = (side > 0 ? lanternCount : 0) + i;
      lanterns.setMatrixAt(index, m.matrix);
      const color = i % 3 === 0 ? c1.clone().lerp(new THREE.Color(0xffffff), 0.15) : new THREE.Color(0xff7a2e);
      lanterns.setColorAt(index, color);
      glowPos.push(x, y, z);
      glowCol.push(color.clone().multiplyScalar(0.45));
      if (i > 0) wire.push(x, y + 0.3, z + 1.45, x, y + 0.3, z);
    }
  }
  scene.add(lanterns);
  const wireLine = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: 0x0a0808 }));
  scene.add(wireLine);
  const glows = createGlows(stage, { positions: glowPos, colors: glowCol, size: 1.1, texture: glow, flicker: 0.3 });
  scene.add(glows.points);

  // The gate: two pillars and two beams, vermilion, and the watcher over it.
  const vermilion = new THREE.MeshStandardMaterial({ color: 0xc8321e, roughness: 0.55, emissive: 0x300800, emissiveIntensity: 0.4 });
  const black = new THREE.MeshStandardMaterial({ color: 0x141014, roughness: 0.6 });
  const gate = new THREE.Group();
  gate.position.set(0, 0, GATE_Z);
  for (const x of [-2.6, 2.6]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 6, 16), vermilion);
    pillar.position.set(x, 3, 0);
    gate.add(pillar);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.5, 16), black);
    foot.position.set(x, 0.25, 0);
    gate.add(foot);
  }
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.32, 0.3), vermilion);
  nuki.position.y = 4.9;
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(8, 0.38, 0.55), vermilion);
  kasagi.position.y = 6.05;
  const top = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.22, 0.7), black);
  top.position.y = 6.33;
  gate.add(nuki, kasagi, top);
  scene.add(gate);

  // The watcher: a great round lantern over the gate, with a face of light.
  const watcherMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: RED, emissiveIntensity: 2.2, roughness: 0.5 });
  const watcher = new THREE.Mesh(new THREE.SphereGeometry(1.05, 32, 20), watcherMat);
  watcher.scale.set(1, 1.15, 1);
  watcher.position.set(0, 8.2, GATE_Z);
  scene.add(watcher);
  for (const y of [1.22, -1.22]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.18, 24), black);
    cap.position.set(0, 8.2 + y, GATE_Z);
    scene.add(cap);
  }
  const watcherGlow = glowSprite(glow, RED, 7, 0.7);
  watcherGlow.position.copy(watcher.position);
  scene.add(watcherGlow);

  // Petals (or snow, in the event's colour) on the breeze, and fireworks.
  const petals = createDrift(stage, { count: 380, box: [14, 9, 40], color: c1.clone().lerp(new THREE.Color(0xffffff), 0.45), size: [0.05, 0.12], wind: [0.25, -0.35, 0.1], sway: 0.8, texture: soft, opacity: 0.8 });
  petals.points.position.set(0, 4, -14);
  scene.add(petals.points);
  const fireworks = Array.from({ length: high ? 4 : 2 }, (_, i) =>
    createBurst(stage, { count: 260, colors: [i % 2 ? c1 : new THREE.Color(0xffc86a), 0xffffff], speed: [3, 6], life: [1.2, 2], size: [0.25, 0.5], gravity: 1.6, drag: 1.1, texture: sparkle, seed: 30 + i, twinkle: true }),
  );
  const fireworkNext = fireworks.map((_, i) => 0.6 + i * 1.1);
  fireworks.forEach((f) => scene.add(f.points));

  // Speed lines while running: streaks that come at the camera.
  const streaks = createDrift(stage, { count: 160, box: [8, 5, 16], color: 0xffffff, size: [0.03, 0.06], wind: [0, 0, 14], sway: 0, texture: soft, opacity: 0 });
  camera.add(streaks.points);
  streaks.points.position.z = -8;
  scene.add(camera);

  // The edge of the view goes red on a red light: a vignette on the camera.
  const vignetteMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: RED.clone() }, uAmount: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAmount;
      varying vec2 vUv;
      void main() {
        float d = length((vUv - 0.5) * vec2(1.6, 1.0));
        gl_FragColor = vec4(uColor, smoothstep(0.5, 1.05, d) * uAmount);
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const vignette = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), vignetteMat);
  vignette.frustumCulled = false;
  vignette.renderOrder = 1000;
  scene.add(vignette);

  // Caught: the watcher's searchlight, a red beam from it onto you.
  const beamLength = 40;
  const beamGeo = new THREE.ConeGeometry(1.6, beamLength, 32, 1, true);
  // Apex at the watcher, opening towards +z (where it is aimed with lookAt).
  beamGeo.translate(0, -beamLength / 2, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 }, uColor: { value: RED.clone() } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vAlong = position.z / ${beamLength.toFixed(1)};
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float edge = pow(abs(dot(vNormal, vView)), 1.2);
        gl_FragColor = vec4(uColor * 1.5, (1.0 - vAlong * 0.6) * edge * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 8.2, GATE_Z);
  beam.visible = false;
  scene.add(beam);
  const spot = new THREE.SpotLight(RED, 0, 60, 0.12, 0.4, 1);
  spot.position.copy(beam.position);
  scene.add(spot, spot.target);

  // The portal: a vortex that opens in the paving under your feet.
  const portalMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpen;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > uOpen) discard;
        float a = atan(p.y, p.x);
        // Spiral arms turning inwards, brighter at the rim, black at the heart.
        float arms = 0.5 + 0.5 * sin(a * 5.0 + r * 14.0 - uTime * 9.0);
        float rim = smoothstep(uOpen - 0.25, uOpen, r);
        float depth = smoothstep(0.0, uOpen, r);
        vec3 violet = vec3(0.55, 0.1, 0.9);
        vec3 hot = vec3(1.0, 0.25, 0.35);
        vec3 c = mix(violet, hot, arms * depth) * depth * (0.6 + arms) + hot * rim * 2.0;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), portalMat);
  portal.rotation.x = -Math.PI / 2;
  portal.position.y = 0.02;
  portal.visible = false;
  scene.add(portal);
  const pull = createBurst(stage, { count: 260, colors: [0xb44dff, 0xff4f6e, 0xffffff], speed: [0, 0], life: [0.5, 0.9], size: [0.05, 0.12], shape: 'in', radius: 2.6, stagger: 0.9, texture: sparkle, seed: 23 });
  scene.add(pull.points);
  // Falling through: the view goes black, then comes back at the start.
  const fadeMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
  const fade = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), fadeMat);
  fade.position.z = -0.3;
  fade.renderOrder = 1001;
  camera.add(fade);

  let params = first;
  let fail: 'caught' | 'portal' | 'back' | null = null;
  let slideId = '';
  let slideAt = 0;
  let fromZ = START_Z;
  let toZ = START_Z;
  let z = START_Z;
  let light: 'green' | 'red' = first.slide.light;
  let lightAt = -10;
  let stride = 0;
  let now = 0;
  const color = RED.clone();
  const zOf = (progress: number) => lerp(START_Z, END_Z, progress);

  const apply = (p: LightsParams) => {
    params = p;
    if (p.slide.id !== slideId) {
      slideId = p.slide.id;
      slideAt = now;
      fromZ = z;
      toZ = zOf(p.slide.progress);
      if (p.slide.light !== light) {
        light = p.slide.light;
        lightAt = now;
      }
      fail = p.slide.fail ?? null;
      if (fail === 'portal') {
        portal.position.set(0, 0.02, z - 0.6);
        pull.points.position.set(0, 0.3, z - 0.6);
        pull.fire(now);
      }
      if (fail === 'back') z = START_Z;
    }
  };

  stage.onFrame((t, dt) => {
    now = t;
    const green = light === 'green';
    const waiting = params.waiting;
    const sinceLight = t - lightAt;

    // The run: from where the last slide left off to where this one says, over most of the slide.
    const runK = easeInOutCubic(clamp01((t - slideAt) / 0.72));
    const last = z;
    const sinceSlide = t - slideAt;
    // Caught: you were still moving when it turned red, a stumble forward that it sees.
    if (fail === 'caught') z = lerp(fromZ, toZ, easeOutCubic(clamp01(sinceSlide / 0.45)));
    else z = waiting ? lerp(z, GATE_Z + 9.5, damp(0.8, dt)) : green ? lerp(fromZ, toZ, runK) : z;
    const speed = dt > 0 ? Math.abs(z - last) / dt : 0;
    stride += Math.abs(z - last) * 2.4;

    // Near the gate the watcher is right overhead: less of its glow, or it fills the view.
    const nearGate = clamp01((z - (END_Z + 12)) / -12);
    const close = 1 - 0.55 * (waiting ? 1 : nearGate);
    // Colour of the watcher: a snap to the new light, a flicker as it turns.
    const want = waiting ? GOLD : green ? GREEN : RED;
    color.lerp(want, damp(0.06, dt));
    const flicker = sinceLight < 0.25 ? (Math.sin(sinceLight * 90) > 0 ? 1 : 0.3) : 1;
    watcherMat.emissive.copy(color);
    watcherMat.emissiveIntensity = (waiting ? 1.2 + Math.sin(t * 4) * 0.4 : 2.2 * close) * flicker;
    watcherGlow.material.color.copy(color);
    watcherGlow.material.opacity = 0.65 * flicker * close;
    watcherGlow.scale.setScalar(7 + Math.sin(t * 3) * 0.3);
    watchLight.color.copy(color);
    watchLight.intensity = 55 * flicker * close;
    // It turns to look: a small turn when the light changes.
    watcher.rotation.y = Math.sin(easeOutCubic(clamp01(sinceLight / 0.4)) * Math.PI) * 0.4 * (green ? 1 : -1);

    // Red: the edges go red and throb like a heartbeat.
    const beat = Math.max(0, Math.sin(t * 7.5)) ** 8;
    vignetteMat.uniforms.uColor.value.copy(green || waiting ? GREEN : RED);
    vignetteMat.uniforms.uAmount.value = waiting ? 0 : green ? Math.max(0, 0.2 - sinceLight * 0.5) : Math.min(0.4, sinceLight * 2.5) * (0.7 + beat * 0.3);

    // The camera is the runner: eyes at 1.6 m, a bob with the stride, a lean forward when running.
    const running = clamp01(speed / 12);
    const bob = Math.sin(stride) * 0.09 * running;
    const frozenShiver = !green && !waiting ? shake(sinceLight, 0.35, 0.05) : { x: 0, y: 0 };
    const hold = !green && !waiting ? Math.sin(t * 13) * 0.004 : 0;
    camera.position.set(Math.sin(stride * 0.5) * 0.06 * running + frozenShiver.x + hold, 1.6 + bob + frozenShiver.y, z);
    // Up towards the watcher as the gate comes near.
    const lookUp = (waiting ? 5.4 : 2.6 + nearGate * 2.2) - running * 0.3;
    camera.lookAt(0, lookUp, z - 12);
    camera.rotation.z += Math.sin(stride * 0.5) * 0.012 * running;
    camera.fov = 52 + running * 8;

    // Caught: the beam swings onto you, everything throbs red.
    const caught = fail === 'caught' || fail === 'portal';
    beam.visible = caught;
    if (caught) {
      const k = fail === 'caught' ? clamp01((sinceSlide - 0.35) / 0.3) : 1;
      // On the ground just ahead of you: you see the cone come down and the ring of light at your feet.
      beam.lookAt(0, 0, z - 2.5);
      beamMat.uniforms.uOpacity.value = k * (0.35 + Math.max(0, Math.sin(t * 18)) * 0.25);
      spot.intensity = k * 400;
      spot.target.position.set(0, 0, z - 2.5);
      const hit = fail === 'caught' ? shake(sinceSlide - 0.35, 0.6, 0.08) : { x: 0, y: 0 };
      camera.position.x += hit.x;
      camera.position.y += hit.y;
      vignetteMat.uniforms.uColor.value.copy(RED);
      vignetteMat.uniforms.uAmount.value = 0.45 + k * 0.4 * (0.6 + 0.4 * Math.sin(t * 18));
    } else spot.intensity = 0;

    // The portal opens under you; you look down, and fall.
    portal.visible = fail === 'portal';
    if (fail === 'portal') {
      portalMat.uniforms.uTime.value = t;
      portalMat.uniforms.uOpen.value = easeOutCubic(clamp01(sinceSlide / 0.5)) * 0.95;
      const look = easeInOutCubic(clamp01(sinceSlide / 0.5));
      const fall = easeInQuad(clamp01((sinceSlide - 0.6) / 0.8));
      camera.position.set(0, 1.6 - fall * 5, z - fall * 0.6);
      camera.lookAt(0, lerp(lookUp, -2, look), z - lerp(12, 1.2, look));
      camera.rotation.z += fall * 4;
      camera.fov = 52 + fall * 40;
      fadeMat.opacity = clamp01((sinceSlide - 1.0) / 0.4);
    } else if (fail === 'back') {
      // Coming to at the start line, reeling.
      const k = clamp01(sinceSlide / 1.2);
      fadeMat.opacity = 1 - easeOutCubic(clamp01(sinceSlide / 0.6));
      camera.rotation.z += Math.sin(t * 3) * 0.12 * (1 - k);
      camera.position.y -= (1 - k) * 0.5;
      camera.fov = 60 - k * 8;
      vignetteMat.uniforms.uColor.value.copy(RED);
      vignetteMat.uniforms.uAmount.value = 0.35 * (1 - k) + 0.15;
    } else fadeMat.opacity = 0;
    pull.update(t);
    camera.updateProjectionMatrix();
    near.position.set(0, 3.2, z - 2);

    // Streaks while running.
    streaks.material.uniforms.uOpacity.value = running * 0.8;
    streaks.update(t);

    // Fireworks, one after another, over the gate.
    fireworks.forEach((f, i) => {
      if (t > fireworkNext[i]) {
        f.points.position.set((random() - 0.5) * 18, 11 + random() * 5, GATE_Z - 6 - random() * 10);
        f.fire(t);
        fireworkNext[i] = t + 2.2 + random() * 1.8;
      }
      f.update(t);
    });
    petals.update(t);
    glows.update(t);
    sky.material.uniforms.uGlow.value.copy(c1).lerp(color, 0.35);
  });

  stage.setBloom(0.55, 0.45, 0.82);
  apply(first);
  return { update: apply };
};
