import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { Feet } from './feet';
import { bodyAt, runningAt, sprintingAt, strideAt } from './gait';
import { Idling, STANCES, during } from './idle';
import type { Act, ArmRest, FootRest, Manner, StanceName } from './idle';
import { Arm, Leg } from './limbs';
import { loadModel } from './model';
import type { CastName } from './model';
import { Springs } from './springs';
import type { Capsule, Drape, SpringLook } from './springs';

/**
 * Someone of the cast, alive: the main character or a companion. They stand
 * with their weight on one leg, shift, and do small things with their hands;
 * walk, jog and sprint, arms against legs, the chest against the hips and the
 * head steady over them; brake through the slower gaits and step to a stand;
 * jump and land, sit, punch, wave, hold things. Hair and cloth swing after
 * them; they blink, look where they look, and smile.
 */

export interface Motion {
  /** m/s over the ground. */
  speed: number;
  /** rad/s, positive to their left. */
  turning: number;
  airborne: boolean;
  /** m/s upwards. */
  rising: number;
  /** Where to look, from straight ahead, radians. */
  look: number;
  /** Sitting on something; the scene lowers the body onto it (SEAT_DROP). */
  sitting?: boolean;
  /** A punch thrown, 0 to 1 (out and back). */
  punch?: number;
  /** Waving, 0 to 1 (up, to and fro, and down). */
  wave?: number;
  /** Something held up in the right hand, or in both arms. */
  holding?: 'hand' | 'arms';
  /** Talking: the mouth moves. */
  talking?: boolean;
  /** To do this (once, when it changes), or to stand like this, instead of what they would by themselves. */
  act?: Act;
  stance?: StanceName;
}

export interface Figure {
  readonly root: THREE.Group;
  /** Where what they hold is, in the world. */
  readonly hand: THREE.Vector3;
  update(t: number, dt: number, motion: Motion): void;
}

/** Sitting, the body is this much lower than standing (the scene's; the feet are on the floor below). */
export const SEAT_DROP = 0.42;
/** The hips never sink further than this for a foot that is far away, m: it comes along instead. */
const LOWEST = 0.13;
/** The arms are modelled held out (ARM_OUT in scripts/blender/people/rig.py): this lets them hang. */
const ARMS_DOWN = 0.53;

/** How each chain swings, by the start of its name, and what it is kept out of. */
const SPRINGS: [string, SpringLook, 'head' | 'back' | 'legs'][] = [
  ['fringe', { stiff: 620, drag: 16, weight: 1.5, air: 3.2, radius: 0.006, limit: 0.3, follow: 0.94 }, 'head'],
  ['back', { stiff: 360, drag: 12, weight: 2.5, air: 3.4, radius: 0.008, limit: 0.42, follow: 0.9 }, 'back'],
  ['side', { stiff: 210, drag: 9, weight: 4, air: 2.6, radius: 0.008, limit: 0.5, follow: 0.88 }, 'back'],
  ['tail', { stiff: 130, drag: 6.5, weight: 6, air: 2.3, radius: 0.05, limit: 0.62, follow: 0.82 }, 'back'],
  ['long', { stiff: 120, drag: 7, weight: 7, air: 2.1, radius: 0.02, limit: 0.5, follow: 0.84 }, 'back'],
  ['cord', { stiff: 110, drag: 6, weight: 8, air: 1.9, radius: 0.006, limit: 0.8, follow: 0.82 }, 'back'],
  ['knot', { stiff: 420, drag: 9, weight: 6, air: 2.2, radius: 0.012, limit: 0.7, follow: 0.85 }, 'back'],
  ['strap', { stiff: 260, drag: 7, weight: 7, air: 1.2, radius: 0.01, limit: 0.8, follow: 0.85 }, 'legs'],
  ['pleat', { stiff: 420, drag: 13, weight: 4, air: 1.3, radius: 0.012, limit: 0.85, follow: 0.9 }, 'legs'],
  ['coat', { stiff: 170, drag: 8, weight: 6, air: 1.7, radius: 0.018, limit: 0.7, follow: 0.86 }, 'legs'],
  ['skirt', { stiff: 170, drag: 13, weight: 11, air: 1.1, radius: 0.012, limit: 0.85, follow: 0.9 }, 'legs'],
];

/** How each of them stands about. */
const MANNERS: Partial<Record<string, Manner>> = {
  hero: { stances: ['easy', 'other', 'hip', 'behind'], acts: ['hair', 'look', 'stretch', 'cuff', 'heels'], smile: 0.7 },
  aoi_grammar: { stances: ['neat', 'easy'], acts: ['hair', 'look', 'heels'], smile: 0.45 },
  rin_slang: { stances: ['both', 'hip', 'other', 'behind'], acts: ['stretch', 'look', 'cuff', 'heels'], smile: 1 },
  yui_kanji: { stances: ['hip', 'easy', 'other'], acts: ['look', 'cuff', 'hair'], smile: 0.4 },
  sora_news: { stances: ['neat', 'hip', 'easy'], acts: ['hair', 'look', 'heels'], smile: 0.9 },
};
const PLAIN: Manner = { stances: ['easy', 'other'], acts: ['look'], smile: 0.3 };

const { lerp, clamp, smoothstep } = THREE.MathUtils;
/** A little movement that never repeats: slow, about 1 at most. */
const drift = (t: number, k: number) => Math.sin(t * 0.61 + k * 1.7) * 0.5 + Math.sin(t * 0.37 + k * 3.1) * 0.35 + Math.sin(t * 1.13 + k * 5.3) * 0.15;

export async function makeFigure(stage: Stage, name: CastName, accent: string): Promise<Figure> {
  const model = await loadModel(stage, name, accent);
  const manner = MANNERS[name] ?? PLAIN;
  const root = new THREE.Group();
  const leaning = new THREE.Group();
  leaning.add(model.root);
  root.add(leaning);

  const euler = new THREE.Euler();
  const quaternion = new THREE.Quaternion();
  const pose = (called: string, x = 0, y = 0, z = 0, order: THREE.EulerOrder = 'XYZ') => {
    const { object, turn } = model.bone(called);
    object.quaternion.copy(turn).multiply(quaternion.setFromEuler(euler.set(x, y, z, order)));
  };
  const hips = model.bone('hips');
  const head = model.bone('head').object;
  const chest = model.bone('chest').object;
  const legs = { L: new Leg(model, 'L'), R: new Leg(model, 'R') };
  const arms = { L: new Arm(model, 'L'), R: new Arm(model, 'R') };
  const ankle = model.bone('legL').place.clone().add(hips.place).add(model.bone('kneeL').place).add(model.bone('footL').place);
  const hipSocket = model.bone('legL').place;

  const springs = new Springs();
  const between = (from: string, to: string, radius: number): Capsule => ({ from: model.bone(from).object, to: model.bone(to).object, radius });
  const inTheWay = {
    head: [between('brain', 'brain', 0.083)],
    back: [between('brain', 'brain', 0.083), between('chest', 'neck', 0.105), between('hips', 'chest', 0.112), between('armL', 'armR', 0.06)],
    legs: [between('legL', 'kneeL', 0.078), between('legR', 'kneeR', 0.078), between('kneeL', 'footL', 0.058), between('kneeR', 'footR', 0.058)],
  };
  const overSkirt = model.chains.some(({ name: chain }) => chain.startsWith('skirt'));
  const overLegs = (radius: number): Drape => ({ middle: hips.object, legs: ['L', 'R'].map((side) => ['leg', 'knee', 'foot'].map((part) => model.bone(part + side).object)), radius });
  for (const { name: chain, bones } of model.chains) {
    const kind = SPRINGS.find(([start]) => chain.startsWith(start));
    if (!kind) throw new Error(`Nothing says how ${chain} swings`);
    springs.add(bones, kind[1], inTheWay[kind[2]], /^(skirt|pleat)/.test(chain) ? overLegs(chain.startsWith('pleat') ? 0.092 : 0.07) : chain.startsWith('coat') && overSkirt ? overLegs(0.092) : undefined);
  }

  const idle = new Idling(manner);
  const feet = new Feet();
  const hand = new THREE.Vector3();
  const grip = new THREE.Vector3(0, -0.09, 0.01);
  const target = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const air3 = new THREE.Vector3();
  const wind = new THREE.Vector3();
  /** How they stand, going over from one stance to the next. */
  const stand = { weight: 0, turn: 0, left: { ...STANCES[manner.stances[0]].left }, right: { ...STANCES[manner.stances[0]].right }, L: { hip: 0, behind: 0, front: 0 }, R: { hip: 0, behind: 0, front: 0 } };
  let pace = 0;
  let air = 0;
  let sit = 0;
  let landing = 0;
  let lean = 0;
  let push = 0;
  let look = 0;
  let gaze = 0;
  let hold = 0;
  let both = 0;
  let effort = 0;
  let low = 0;
  let standing = 1;
  let talk = 0;
  let wasAirborne = false;
  let before = 0;
  let blinkIn = 2;
  let glance = { x: 0, y: 0, in: 1 };
  const place = { x: 0, z: 0, facing: 0 };
  let started = false;
  let begun: Act | undefined;

  /** An arm: forward (-) and back (+) at the shoulder, away from the body, turned in, bent at the elbow. */
  const arm = (side: 'L' | 'R', swing: number, away: number, turn: number, elbow: number, curl: number, wrist = 0) => {
    const s = side === 'L' ? 1 : -1;
    pose(`arm${side}`, swing, turn * s, (away - ARMS_DOWN) * s, 'ZXY');
    pose(`elbow${side}`, -elbow, 0, 0);
    pose(`hand${side}`, -0.06 + wrist, 0, -0.05 * s);
    pose(`fingers${side}`, 0, 0, -curl * 0.85 * s);
    pose(`tips${side}`, 0, 0, -curl * 1.05 * s);
    pose(`thumb${side}`, curl * 0.4, 0, -curl * 0.35 * s);
  };
  /** A point of a bone's own space, in the world. */
  const of = (out: THREE.Vector3, bone: THREE.Object3D, x: number, y: number, z: number) => out.set(x, y, z).applyMatrix4(bone.matrixWorld);

  return {
    root,
    hand,
    update(t, dt, { speed, turning, airborne, rising, look: wanted, sitting = false, punch = 0, wave = 0, holding, talking = false, act, stance: asked }) {
      const ease = (rate: number) => 1 - Math.exp(-rate * dt);
      // Put somewhere else: standing there, as if they always had.
      const moved = Math.hypot(root.position.x - place.x, root.position.z - place.z);
      if (!started || moved > 1.5) feet.reset();
      started = true;
      place.x = root.position.x;
      place.z = root.position.z;
      place.facing = root.rotation.y;

      pace += (speed - pace) * ease(22);
      air += (Number(airborne) - air) * ease(airborne ? 13 : 17);
      sit += (Number(sitting) - sit) * ease(6);
      hold += (Number(holding !== undefined) - hold) * ease(8);
      both += (Number(holding === 'arms') - both) * ease(8);
      talk += (Number(talking) - talk) * ease(10);
      if (wasAirborne && !airborne) landing = 1;
      wasAirborne = airborne;
      landing = Math.max(0, landing - dt * 2.9);
      const crouch = during(1 - landing, 0.22, 0.72) * (landing > 0 ? 1 : 0) * (1 - smoothstep(pace, 2, 7) * 0.6);
      // Picking up speed leans into it, braking leans back against it.
      const change = dt > 0 ? clamp((speed - before) / dt, -20, 20) : 0;
      before = speed;
      push += (change - push) * ease(7);

      const run = runningAt(pace);
      const sprint = sprintingAt(pace);
      effort += (sprint - effort) * ease(sprint > effort ? 0.3 : 0.16);

      // --- How they stand, and what they do with their hands. ---
      const busy = feet.going || air > 0.05 || sit > 0.05 || punch > 0 || wave > 0 || hold > 0.05 || talk > 0.3;
      if (act && act !== begun) idle.begin(act);
      begun = act;
      idle.step(dt, busy);
      if (asked) idle.stance = asked;
      const stance = STANCES[idle.stance];
      const over = ease(2.2);
      stand.weight += (stance.weight - stand.weight) * over;
      stand.turn += (stance.turn - stand.turn) * over;
      // A foot's place changes at once: it takes a step there.
      Object.assign(stand.left, stance.left satisfies FootRest);
      Object.assign(stand.right, stance.right satisfies FootRest);
      for (const [side, rest] of [['L', stance.leftArm], ['R', stance.rightArm]] as const)
        for (const kind of ['hip', 'behind', 'front'] as const satisfies ArmRest[]) stand[side][kind] += (Number(rest === kind && !busy && !(idle.act && idle.act !== 'look' && idle.act !== 'heels')) - stand[side][kind]) * ease(3.4);

      // --- The feet. Braking, they land further out in front. ---
      feet.update(dt, airborne || sitting ? 0 : speed, place, stand, lerp(0.058, lerp(0.032, 0.016, sprint), run), clamp(-push * 0.011, -0.03, 0.09) * (feet.going ? 1 : 0), change);
      standing += (Number(!feet.going) - standing) * ease(6);
      const still = standing * (1 - air) * (1 - sit);
      const go = (1 - standing) * (1 - air) * (1 - sit);
      const stride = strideAt(pace);
      const body = bodyAt(feet.phase, pace, stride);
      const heels = idle.of('heels', 0.3, 0.35) * still;
      const stretch = idle.of('stretch', 0.3, 0.26) * still;
      const tidy = idle.of('hair', 0.24, 0.3) * still;
      const cuff = idle.of('cuff', 0.24, 0.28) * still;
      const looking = idle.of('look', 0.2, 0.24) * still;
      const breath = Math.sin(t * (1.55 + effort * 2.8)) * (0.55 + effort * 0.9);

      // --- The hips: over the foot that carries, and never higher than the legs reach. ---
      const sway = stand.weight + drift(t, 1) * 0.12;
      const twist = body.turn * go + stand.turn * still * 0.5;
      const drop = body.drop * go + (-stand.weight * 0.075 + drift(t, 2) * 0.006) * still;
      const forward = go * lerp(0.03, lerp(0.1, 0.23, sprint), run) + clamp(push * 0.016, -0.16, 0.16) + crouch * 0.3 + air * 0.05;
      const bob = body.y * go + breath * 0.0012 * still + stretch * 0.004;
      const x = body.x * go + sway * 0.03 * still;
      const z = go * lerp(0.01, 0.025, run) - crouch * 0.035 + drift(t, 3) * 0.004 * still;
      let fits = 0;
      for (const [foot, s] of [[feet.left, 1], [feet.right, -1]] as const) {
        if (!foot.planted || air > 0.5 || sit > 0.5) continue;
        const aside = hipSocket.x * s + x - foot.at.x;
        const ahead = hipSocket.z + hips.place.z + z - (foot.at.z + ankle.z);
        const up = Math.sqrt(Math.max(0.2, (legs.L.length * 0.992) ** 2 - aside * aside - ahead * ahead));
        fits = Math.max(fits, hips.place.y + bob + hipSocket.y - (ankle.y + foot.at.y + up));
      }
      low += (Math.max(Math.min(fits, LOWEST), go * lerp(0.01, lerp(0.045, 0.06, sprint), run)) - low) * ease(fits > low ? 22 : 9);
      hips.object.position.set(hips.place.x + x, hips.place.y - low + bob - crouch * 0.2 - air * 0.02 + heels * 0.035, hips.place.z + z);
      pose('hips', forward * 0.4 - sit * 0.14, twist, drop);

      // --- The legs. ---
      for (const [side, s, foot] of [['L', 1, feet.left], ['R', -1, feet.right]] as const) {
        target.set(foot.at.x, ankle.y + foot.at.y + heels * 0.045, ankle.z + foot.at.z);
        let pitch = foot.pitch + heels * 0.42;
        let toe = foot.toe + heels * 0.4;
        let toes = foot.turn;
        if (air > 0.001) {
          // Up: one knee high, the other leg trailing. Down: both reaching for the ground.
          const up = smoothstep(rising, -3, 4);
          const lead = s === 1;
          target.lerp(air3.set(ankle.x * 0.85 * s, ankle.y + lerp(lead ? 0.12 : 0.05, lead ? 0.4 : 0.18, up), ankle.z + lerp(lead ? 0.17 : -0.1, lead ? 0.08 : -0.4, up)), air);
          pitch = lerp(pitch, lerp(0.28, lead ? 0.45 : 1.05, up), air);
          toe = lerp(toe, 0, air);
          toes = lerp(toes, 0.05 * s, air);
        }
        if (sit > 0.001) {
          target.lerp(air3.set(ankle.x * 0.92 * s, ankle.y + sit * SEAT_DROP, ankle.z + 0.4 + (s === 1 ? 0.035 : -0.02)), sit);
          pitch *= 1 - sit;
          toe *= 1 - sit;
          toes = lerp(toes, 0.06 * s, sit);
        }
        // The knee goes over the toes; running, straight ahead.
        legs[side].reach(target, toes * lerp(0.8, 0.3, go * run) - 0.02 * s * go, toes, pitch, toe);
      }

      // --- The trunk, against the hips: what the chest and the head don't do is what makes it a body. ---
      const jab = Math.sin(Math.min(1, punch) * Math.PI);
      const counter = -body.turn * go * lerp(1.9, 2.3, run);
      const about = looking * Math.sin(idle.at * Math.PI * 2.2 - 0.4);
      const back = -drop;
      pose('spine', forward * 0.35 + sit * 0.1 - breath * 0.004 - stretch * 0.1, counter * 0.4 + jab * 0.25 + about * 0.12 - stand.turn * still * 0.2, back * 0.75 + drift(t, 4) * 0.008 * still);
      pose('chest', forward * 0.25 + breath * 0.014 + sit * 0.05 - stretch * 0.14 - stand.L.behind * 0.04 + cuff * 0.05, counter * 0.6 + jab * 0.4 + about * 0.2 - stand.turn * still * 0.2, back * 0.6 + drift(t, 5) * 0.008 * still);
      for (const [side, s] of [['L', 1], ['R', -1]] as const) {
        const armBack = body.leftArm * s * go;
        pose(`shoulder${side}`, 0, -armBack * lerp(0.05, 0.15, run) * s, s * (breath * 0.013 + air * 0.1 + stretch * 0.34 + crouch * 0.05 - stand[side].hip * 0.03 + (side === 'R' ? tidy * 0.12 : 0)));
      }

      // --- The arms: each with the other leg; walking they hang and swing, running they are bent and drive. ---
      for (const [side, s] of [['L', 1], ['R', -1]] as const) {
        const right = side === 'R';
        const swing = body.leftArm * s;
        const backward = Math.max(0, swing);
        const onward = Math.max(0, -swing);
        let fore = go * lerp(backward * 0.34 - onward * 0.32, lerp(0.12 + backward * 0.62 - onward * 0.42, 0.08 + backward * 0.92 - onward * 0.86, sprint), run) + still * (0.035 + drift(t, 6 + s) * 0.012);
        let away = lerp(0.1 + breath * 0.006, lerp(0.09, 0.17, sprint) + backward * 0.09, go * run) + air * 0.55 - stand.weight * s * 0.02 * still;
        // In front of the chest as it comes forward, not across it.
        let turned = lerp(-0.22, lerp(-0.14, -0.34, onward), go * run);
        let elbow = lerp(0.2 + onward * 0.16 * go, lerp(1.42, 1.5, sprint) + onward * lerp(0.2, 0.42, sprint) - backward * lerp(0.16, 0.3, sprint), go * run) + air * 0.45 + crouch * 0.25;
        let curl = lerp(0.3 + drift(t, 8 + s) * 0.04, lerp(0.62, 0.9, sprint), go * run) - air * 0.1;
        let wrist = go * run * 0.08;
        fore = lerp(fore, -0.18 + (s === 1 ? -0.2 : 0.24), air);
        fore = lerp(fore, -0.4, sit);
        elbow = lerp(elbow, 0.74, sit);
        if (right) {
          // Something held is held up before them.
          fore = lerp(fore, -0.32 + fore * 0.3, hold);
          elbow = lerp(elbow, 1.2, hold);
          curl = lerp(curl, 0.85, hold);
          const up = during(wave, 0.22, 0.24);
          fore = lerp(fore, -0.22, up);
          away = lerp(away, 1.2, up);
          // The forearm up, and to and fro.
          turned = lerp(turned, 1.75, up);
          elbow = lerp(elbow, 1.8 + Math.sin(t * 9.5) * 0.26, up);
          curl = lerp(curl, 0.08, up);
          wrist += Math.sin(t * 9.5 - 0.9) * 0.16 * up;
          fore = lerp(fore, -1.6, jab);
          elbow = lerp(elbow, 0.06, jab);
          curl = lerp(curl, 1.3, Math.min(1, jab * 3));
        } else {
          fore = lerp(fore, -0.32 + fore * 0.3, both);
          elbow = lerp(elbow, 1.2, both);
          // The guard stays up while the other hits.
          fore = lerp(fore, -0.7, jab);
          elbow = lerp(elbow, 2.0, jab);
          curl = lerp(curl, 1.2, jab);
        }
        curl = lerp(curl, 0.12, Math.max(stretch * 0.6, right ? tidy : 0));
        curl = lerp(curl, 0.5, stand[side].hip);
        arm(side, fore, away, turned, elbow, curl, wrist);
      }

      // --- The head and the face: the eyes go first, the head after them, and it stays level over the run. ---
      glance.in -= dt;
      if (glance.in < 0) {
        // Mostly ahead; now and then at something, with the lids.
        const away = Math.random() < 0.45;
        glance = { x: away ? (Math.random() - 0.5) * 1.1 : (Math.random() - 0.5) * 0.2, y: away ? (Math.random() - 0.6) * 0.5 : 0, in: 0.6 + Math.random() * (away ? 1.4 : 3) };
        if (away && Math.random() < 0.35) blinkIn = Math.min(blinkIn, 0);
      }
      const to = clamp(wanted, -1.15, 1.15);
      const facing = to * (1 - go * run * 0.55) + (drift(t, 9) * 0.09 + glance.x * 0.16) * still * (Math.abs(to) < 0.3 ? 1 : 0.3) + about * 0.75 + clamp(turning * 0.09, -0.45, 0.45) * go;
      look += (facing - look) * ease(4.2);
      gaze += (clamp((facing - look) * 1.5 + glance.x * still * 0.8 + about * 0.3, -1, 1) - gaze) * ease(16);
      const hipsTurn = twist + counter;
      pose('neck', -forward * 0.45 - 0.02 + cuff * 0.12 - stretch * 0.05, look * 0.4 - hipsTurn * 0.5 - stand.turn * still * 0.2, -back * 0.2);
      pose(
        'head',
        -forward * 0.5 + crouch * 0.1 + breath * 0.005 - stretch * 0.16 + cuff * 0.26 + tidy * 0.1 + sit * 0.05 + drift(t, 10) * 0.018 * still - glance.y * 0.08 * still,
        look * 0.6 - hipsTurn * 0.5 - tidy * 0.14,
        -back * 0.3 + (drift(t, 11) * 0.03 + stand.weight * 0.035) * still - tidy * 0.16 - look * 0.05,
      );

      // --- Hands that touch something: brought exactly there. ---
      leaning.rotation.z = lean;
      lean += (clamp(-turning * 0.03, -0.2, 0.2) * go * (0.3 + run * 0.7) - lean) * ease(7);
      const reaches = Math.max(stretch, tidy, cuff, both, ...(['L', 'R'] as const).map((side) => Math.max(stand[side].hip, stand[side].behind, stand[side].front)));
      if (reaches > 0.002) {
        root.updateMatrixWorld(true);
        for (const [side, s] of [['L', 1], ['R', -1]] as const) {
          const { hip, behind, front } = stand[side];
          arms[side].reach(of(target, hips.object, 0.172 * s, 0.085, 0.03), of(pole, chest, 0.62 * s, -0.1, -0.3), hip);
          arms[side].reach(of(target, hips.object, 0.045 * s, 0.035, -0.215), of(pole, chest, 0.5 * s, -0.1, -0.5), behind);
          arms[side].reach(of(target, hips.object, 0.055 * s, 0.02, 0.185 + (s === 1 ? 0.012 : -0.01)), of(pole, chest, 0.5 * s, -0.3, -0.25), front);
          // Overhead, the hands together, a little before the crown; the elbows wide, beside the head and never before it.
          arms[side].reach(of(target, chest, 0.045 * s, 0.665 + stretch * 0.03, 0.03), of(pole, chest, 0.8 * s, 0.45, -0.12), stretch);
        }
        // Fingers through the hair at the temple, and back behind the ear.
        const behindEar = smoothstep(idle.at, 0.34, 0.7);
        if (tidy > 0) arms.R.reach(of(target, head, lerp(-0.138, -0.142, behindEar), lerp(0.03, -0.028, behindEar), lerp(0.12, 0.028, behindEar)), of(pole, chest, -0.62, -0.3, 0.25), tidy);
        if (cuff > 0) {
          arms.L.reach(of(target, chest, 0.05, -0.13, 0.25), of(pole, chest, 0.6, -0.4, 0), cuff);
          root.updateMatrixWorld(true);
          arms.R.reach(of(target, model.bone('elbowL').object, -0.075, -0.205 + Math.sin(idle.at * 22) * 0.012, 0.055), of(pole, chest, -0.6, -0.45, 0), cuff);
        }
      }

      blinkIn -= dt;
      // Now and then twice.
      if (blinkIn < -0.17) blinkIn = Math.random() < 0.16 ? 0.1 : 2 + Math.random() * 3.6;
      const lids = blinkIn < 0 ? Math.sin((-blinkIn / 0.17) * Math.PI) : 0;
      const greets = during(wave, 0.15, 0.25);
      model.express({
        blink: clamp(Math.max(lids * 1.2, stretch * 1.1 - 0.1, sprint * 0.1 + jab * 0.2), 0, 1),
        smile: clamp(still * manner.smile + greets + sit * 0.4 - jab - sprint * 0.5, 0, 1),
        open: clamp(smoothstep(effort, 0.5, 0.95) * 0.6 + air * smoothstep(rising, 1.5, 4.5) * 0.7 + greets * 0.75 + jab * 0.8 + talk * (0.35 + 0.5 * Math.abs(Math.sin(t * 11) * Math.sin(t * 4.3))), 0, 1) * (1 - stretch),
        brows: greets * 0.7 + air * 0.4 - jab * 0.9 - sprint * 0.3 + glance.y * still * 0.25,
        gazeX: gaze,
        gazeY: clamp(glance.y * still - cuff * 0.9 - tidy * 0.3, -1, 1),
      });

      // --- What hangs on them, and where the hand is. ---
      root.updateMatrixWorld(true);
      wind.set(Math.sin(t * 0.7) * 0.32 + Math.sin(t * 2.3) * 0.16, 0, Math.cos(t * 0.5) * 0.28 + Math.sin(t * 1.9) * 0.16);
      // On a seat a coat lies on it; a skirt falls over the knees.
      springs.update(dt, root, wind, root.position.y + sit * SEAT_DROP + 0.02, root.position.y + (sit > 0.5 ? 0.8 : 0.02), sit);
      hand.copy(grip).applyMatrix4(model.bone('handR').object.matrixWorld);
    },
  };
}
